# SPDX-License-Identifier: AGPL-3.0-or-later
"""Sign-in of assistants that connect by themselves (docs/mcp.md, "Connecting with a sign-in"; ADR 0030).

The protocol (checks of the requests, PKCE, client secrets) is the one of the MCP library. Here is what belongs to
this server: who may be a client, the person's consent, and the tokens."""

import secrets
import sqlite3
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any
from urllib.parse import urlsplit

from fastapi import Depends, FastAPI, Request
from mcp.server.auth.handlers.authorize import AuthorizationHandler
from mcp.server.auth.handlers.register import RegistrationHandler
from mcp.server.auth.handlers.revoke import RevocationHandler
from mcp.server.auth.handlers.token import TokenHandler
from mcp.server.auth.middleware.client_auth import ClientAuthenticator
from mcp.server.auth.provider import (
    AccessToken,
    AuthorizationCode,
    AuthorizationParams,
    AuthorizeError,
    OAuthAuthorizationServerProvider,
    RefreshToken,
    RegistrationError,
    TokenError,
    construct_redirect_uri,
)
from mcp.server.auth.settings import ClientRegistrationOptions
from mcp.shared.auth import OAuthClientInformationFull, OAuthToken
from pydantic import AnyUrl
from starlette.responses import JSONResponse
from starlette.routing import Route

from .config import Settings
from .db import ACCESS_PREFIX, Database, Principal, _iso, hash_token, now_iso

REFRESH_PREFIX = "ltr_"
ACCESS_LIFE = timedelta(hours=1)
#: A connection not used for this long has to be made again.
REFRESH_LIFE = timedelta(days=90)
#: An answer may be lost on the way: for this long the refresh token just replaced still works.
REPLACED_GRACE = timedelta(minutes=1)
#: How long the person has to answer, and then the assistant to use its code.
REQUEST_LIFE_S = 600.0
CODE_LIFE_S = 60.0
MAX_WAITING = 500
MAX_UNUSED_CLIENTS = 500
MAX_REDIRECTS = 10
MAX_TEXT = 2000
LOOPBACK = frozenset({"localhost", "127.0.0.1", "::1"})
#: The name of who is behind an address. What a client says of itself is never shown as if it were true.
KNOWN = {"claude.ai": "Claude", "claude.com": "Claude", "chatgpt.com": "ChatGPT"}


def _host(uri: str) -> str:
    return (urlsplit(uri).hostname or "").lower()


def _allowed_redirect(uri: str) -> bool:
    """The person's browser is sent there with a code: only HTTPS, or a program on their own computer."""
    parts = urlsplit(uri)
    if parts.username or parts.password or parts.fragment or len(uri) > MAX_TEXT or not parts.hostname:
        return False
    return parts.scheme == "https" or (parts.scheme == "http" and _host(uri) in LOOPBACK)


class Client(OAuthClientInformationFull):
    def validate_redirect_uri(self, redirect_uri: AnyUrl | None) -> AnyUrl:
        """A program on the person's computer listens on a port that changes every time (RFC 8252, 7.3)."""
        if redirect_uri is not None and redirect_uri.scheme == "http" and _host(str(redirect_uri)) in LOOPBACK:
            for known in self.redirect_uris or []:
                if (known.scheme, known.host, known.path) == (
                    redirect_uri.scheme,
                    redirect_uri.host,
                    redirect_uri.path,
                ):
                    return redirect_uri
        return super().validate_redirect_uri(redirect_uri)

    def validate_scope(self, requested_scope: str | None) -> list[str] | None:
        """There are no scopes: what an assistant may do is chosen by the person, on the page that asks."""
        return None


@dataclass
class Waiting:
    """An assistant sent the person here, and the person has not answered yet."""

    client: Client
    params: AuthorizationParams
    expires_at: float


class Code(AuthorizationCode):
    write: bool
    health: bool
    coached: bool
    label: str


class Refresh(RefreshToken):
    connection: str


class Access(AccessToken):
    connection: str


def _keep[T](kept: OrderedDict[str, T], key: str, value: T) -> None:
    """In memory: these last minutes, and a flood of them pushes out the oldest instead of filling the disk."""
    kept[key] = value
    while len(kept) > MAX_WAITING:
        kept.popitem(last=False)


class Connections(OAuthAuthorizationServerProvider[Code, Refresh, Access]):
    def __init__(self, db: Database, public_url: str) -> None:
        self.db = db
        self.url = public_url
        self.resource = f"{public_url}/mcp"
        self.waiting: OrderedDict[str, Waiting] = OrderedDict()
        self.codes: OrderedDict[str, Code] = OrderedDict()

    # Clients: programs, not people. Anyone can add one, and alone it opens nothing.

    async def get_client(self, client_id: str) -> Client | None:
        with self.db.connect() as c:
            row = c.execute("SELECT document FROM oauth_clients WHERE id = ?", (client_id,)).fetchone()
        return Client.model_validate_json(row["document"]) if row else None

    async def register_client(self, client_info: OAuthClientInformationFull) -> None:
        uris = [str(u) for u in client_info.redirect_uris or []]
        if not uris or len(uris) > MAX_REDIRECTS or not all(_allowed_redirect(u) for u in uris):
            raise RegistrationError("invalid_redirect_uri", "redirect_uris must be https, or http on this computer")
        kept = Client(
            client_id=client_info.client_id,
            client_secret=client_info.client_secret,
            client_secret_expires_at=client_info.client_secret_expires_at,
            client_name=(client_info.client_name or "")[:MAX_TEXT] or None,
            redirect_uris=client_info.redirect_uris,
            token_endpoint_auth_method=client_info.token_endpoint_auth_method,
            grant_types=["authorization_code", "refresh_token"],
        )
        now = datetime.now(UTC)
        with self.db.connect() as c:
            c.execute(
                "DELETE FROM oauth_clients WHERE used_at < ? OR (used_at IS NULL AND created_at < ?)",
                (_iso(now - REFRESH_LIFE - timedelta(days=1)), _iso(now - timedelta(days=1))),
            )
            c.execute(
                "DELETE FROM oauth_clients WHERE id IN (SELECT id FROM oauth_clients WHERE used_at IS NULL "
                "ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?)",
                (MAX_UNUSED_CLIENTS - 1,),
            )
            c.execute(
                "INSERT INTO oauth_clients (id, document, created_at) VALUES (?, ?, ?)",
                (kept.client_id, kept.model_dump_json(exclude_none=True), _iso(now)),
            )

    # The question to the person.

    async def authorize(self, client: OAuthClientInformationFull, params: AuthorizationParams) -> str:
        if params.resource is not None and params.resource.rstrip("/") not in (self.resource, self.url):
            raise AuthorizeError("invalid_target", "this server only gives access to its own /mcp")
        if len(params.state or "") > MAX_TEXT * 2 or len(params.code_challenge) > MAX_TEXT:
            raise AuthorizeError("invalid_request", "state or code_challenge is too long")
        request_id = secrets.token_urlsafe(32)
        _keep(self.waiting, request_id, Waiting(client, params, time.time() + REQUEST_LIFE_S))
        return f"{self.url}/#/connect/{request_id}"

    def question(self, request_id: str) -> Waiting | None:
        found = self.waiting.get(request_id)
        return found if found is not None and found.expires_at > time.time() else None

    @staticmethod
    def who_asks(asked: Waiting) -> dict[str, Any]:
        host = _host(str(asked.params.redirect_uri))
        said = " ".join((asked.client.client_name or "").split())
        return {
            "name": KNOWN.get(host),
            "host": host,
            "on_this_computer": host in LOOPBACK,
            "says": said[:60] if said.isprintable() and said else None,
        }

    def answer(
        self,
        request_id: str,
        asked: Waiting,
        who: Principal,
        allow: bool,
        write: bool,
        health: bool,
        coached: bool,
    ) -> str:
        """Uses the question up. Returns where the browser goes back to."""
        self.waiting.pop(request_id, None)
        uri, state = str(asked.params.redirect_uri), asked.params.state
        if not allow:
            return construct_redirect_uri(uri, error="access_denied", state=state)
        about = self.who_asks(asked)
        code = Code(
            code=secrets.token_urlsafe(32),
            scopes=[],
            expires_at=time.time() + CODE_LIFE_S,
            client_id=asked.client.client_id,
            code_challenge=asked.params.code_challenge,
            redirect_uri=asked.params.redirect_uri,
            redirect_uri_provided_explicitly=asked.params.redirect_uri_provided_explicitly,
            resource=self.resource,
            subject=who.user_id,
            write=write,
            health=health,
            coached=coached,
            label=about["name"] or (about["says"] or "MCP" if about["on_this_computer"] else about["host"][:60]),
        )
        _keep(self.codes, code.code, code)
        return construct_redirect_uri(uri, code=code.code, state=state)

    # Tokens. A connection is a row of `tokens`, like any device: the person sees it there and can end it.

    async def load_authorization_code(self, client: OAuthClientInformationFull, authorization_code: str) -> Code | None:
        return self.codes.get(authorization_code)

    async def exchange_authorization_code(
        self, client: OAuthClientInformationFull, authorization_code: Code
    ) -> OAuthToken:
        if self.codes.pop(authorization_code.code, None) is None:
            raise TokenError("invalid_grant", "the code has already been used")
        user_id = str(authorization_code.subject)
        with self.db.connect() as c:
            if c.execute("SELECT 1 FROM users WHERE id = ?", (user_id,)).fetchone() is None:
                raise TokenError("invalid_grant", "the person is no longer on this server")
            # Nobody ever gets this token: it only names the connection, and what it may do.
            named = self.db.insert_token(
                c,
                user_id,
                authorization_code.label,
                "read_write" if authorization_code.write else "read",
                "ai",
                authorization_code.health,
                authorization_code.coached,
            )
            return self._issue(c, hash_token(named), user_id, client.client_id)

    @staticmethod
    def _issue(c: sqlite3.Connection, connection: str, user_id: str, client_id: str) -> OAuthToken:
        now = datetime.now(UTC)
        access, refresh = ACCESS_PREFIX + secrets.token_urlsafe(32), REFRESH_PREFIX + secrets.token_urlsafe(32)
        c.execute("DELETE FROM oauth_tokens WHERE expires_at < ?", (_iso(now),))
        c.executemany(
            "INSERT INTO oauth_tokens (token_hash, kind, connection, user_id, client_id, expires_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            [
                (hash_token(access), "access", connection, user_id, client_id, _iso(now + ACCESS_LIFE)),
                (hash_token(refresh), "refresh", connection, user_id, client_id, _iso(now + REFRESH_LIFE)),
            ],
        )
        c.execute("UPDATE oauth_clients SET used_at = ? WHERE id = ?", (_iso(now), client_id))
        return OAuthToken(
            access_token=access, refresh_token=refresh, expires_in=int(ACCESS_LIFE.total_seconds()), scope=None
        )

    def _find(self, token: str, kind: str) -> sqlite3.Row | None:
        with self.db.connect() as c:
            return c.execute(
                "SELECT o.* FROM oauth_tokens o JOIN tokens t ON t.token_hash = o.connection "
                "WHERE o.token_hash = ? AND o.kind = ? AND o.expires_at > ? AND t.revoked_at IS NULL",
                (hash_token(token), kind, now_iso()),
            ).fetchone()

    async def load_refresh_token(self, client: OAuthClientInformationFull, refresh_token: str) -> Refresh | None:
        row = self._find(refresh_token, "refresh")
        if row is None or row["client_id"] != client.client_id:
            return None
        if row["replaced_at"] is not None and row["replaced_at"] < _iso(datetime.now(UTC) - REPLACED_GRACE):
            # Two hold the same token, and one of them should not: the person connects again.
            self._end(row["connection"])
            return None
        return Refresh(
            token=refresh_token,
            client_id=row["client_id"],
            scopes=[],
            resource=self.resource,
            subject=row["user_id"],
            connection=row["connection"],
        )

    async def exchange_refresh_token(
        self, client: OAuthClientInformationFull, refresh_token: Refresh, scopes: list[str]
    ) -> OAuthToken:
        with self.db.connect() as c:
            c.execute(
                "UPDATE oauth_tokens SET replaced_at = ? WHERE token_hash = ? AND replaced_at IS NULL",
                (now_iso(), hash_token(refresh_token.token)),
            )
            return self._issue(c, refresh_token.connection, str(refresh_token.subject), client.client_id)

    async def load_access_token(self, token: str) -> Access | None:
        row = self._find(token, "access")
        if row is None:
            return None
        return Access(
            token=token,
            client_id=row["client_id"],
            scopes=[],
            resource=self.resource,
            subject=row["user_id"],
            connection=row["connection"],
        )

    async def revoke_token(self, token: Access | Refresh) -> None:
        self._end(token.connection)

    def _end(self, connection: str) -> None:
        with self.db.connect() as c:
            c.execute(
                "UPDATE tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL", (now_iso(), connection)
            )
            c.execute("DELETE FROM oauth_tokens WHERE connection = ?", (connection,))


def add_oauth_routes(
    app: FastAPI,
    db: Database,
    settings: Settings,
    own: Callable[..., Principal],
    body: Callable[[Request], Awaitable[dict[str, Any]]],
    api_error: type[Exception],
) -> None:
    Own = Annotated[Principal, Depends(own)]
    connections = Connections(db, settings.public_url) if settings.public_url else None
    app.state.connections = connections

    @app.get("/api/v1/connections")
    def address(_: Own) -> dict[str, str | None]:
        return {"url": connections.resource if connections else None}

    if connections is None:
        return

    def question(request_id: str) -> Waiting:
        asked = connections.question(request_id)
        if asked is None:
            raise api_error(404, "not_found", "this request is over: start again from the assistant")
        return asked

    @app.get("/api/v1/connections/requests/{request_id}")
    def who_asks(request_id: str, _: Own) -> dict[str, Any]:
        return connections.who_asks(question(request_id))

    @app.post("/api/v1/connections/requests/{request_id}")
    async def answer(request_id: str, request: Request, who: Own) -> dict[str, str]:
        doc = await body(request)
        # A page opened before `coached` existed does not send it.
        choices = [doc.get(name) for name in ("allow", "write", "health")] + [doc.get("coached", False)]
        if not all(isinstance(choice, bool) for choice in choices):
            raise api_error(400, "invalid_document", "allow, write, health and coached must be true or false")
        return {"redirect": connections.answer(request_id, question(request_id), who, *choices)}

    url = connections.url
    server = {
        "issuer": url,
        "authorization_endpoint": f"{url}/oauth/authorize",
        "token_endpoint": f"{url}/oauth/token",
        "registration_endpoint": f"{url}/oauth/register",
        "revocation_endpoint": f"{url}/oauth/revoke",
        "response_types_supported": ["code"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "token_endpoint_auth_methods_supported": ["client_secret_post", "client_secret_basic", "none"],
        "code_challenge_methods_supported": ["S256"],
    }
    resource = {
        "resource": connections.resource,
        "authorization_servers": [url],
        "bearer_methods_supported": ["header"],
        "resource_name": "liftTracker",
    }

    def document(content: dict[str, Any]) -> Callable[[Request], Awaitable[JSONResponse]]:
        async def show(_: Request) -> JSONResponse:
            return JSONResponse(content, headers={"Access-Control-Allow-Origin": "*"})

        return show

    client = ClientAuthenticator(connections)
    handlers = {
        "/oauth/authorize": (AuthorizationHandler(connections).handle, ["GET", "POST"]),
        "/oauth/token": (TokenHandler(connections, client).handle, ["POST"]),
        "/oauth/register": (RegistrationHandler(connections, ClientRegistrationOptions(enabled=True)).handle, ["POST"]),
        "/oauth/revoke": (RevocationHandler(connections, client).handle, ["POST"]),
        "/.well-known/oauth-authorization-server": (document(server), ["GET"]),
        "/.well-known/oauth-protected-resource": (document(resource), ["GET"]),
        "/.well-known/oauth-protected-resource/mcp": (document(resource), ["GET"]),
    }
    for path, (handler, methods) in handlers.items():
        app.router.routes.append(Route(path, handler, methods=methods))
