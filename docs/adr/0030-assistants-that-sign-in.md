# 0030. Assistants on the internet sign in, the person decides what they see

Date: 2026-12-28 · Status: Accepted · Extends [0024](0024-first-run-and-pairing.md) and [0025](0025-groups-and-coach.md)

## Context

The MCP server took only a key, pasted in a command: good for Claude Code on a computer at home. People who use a server on the internet
want to connect the assistant they already have, often a chat on the phone.

- The chats of Claude and ChatGPT connect to an MCP server with OAuth. Neither offers everyone a field for a key.
- The APIs of Anthropic, OpenAI and Google take an address and a bearer token.
- An assistant that reads training data sends them to the company that runs it. Health data are a further step.

## Decision

- **One standard sign-in** on the server itself, with the protocol code of the MCP library already in use. No outside identity service.
- **Clients register by themselves** (dynamic registration). Client ID metadata documents are left out: the server would have
  to fetch addresses that strangers choose, and it may have no way out to the internet.
- **Off by default.** It exists only where `LIFTTRACKER_PUBLIC_URL` is set. A server at home stays closed.
- **The person decides on a page of the app**: writing, and health data, which start off. No OAuth scopes, because a
  chat asks for all of them and the person would not see the difference.
- **A connection is a device**: same list, same way to end it, same rules for what an assistant may do.
- **Keys stay**, for programs, APIs and coaches.

## Consequences

- Any assistant that follows the MCP specification can connect. None has been tried yet with the real service.
- The server keeps registered clients and tokens (as hashes) in its database, and removes the unused ones.
- An unknown site can ask, as with every sign-in of this kind. The page names the address and warns.
- What an assistant has already read cannot be taken back.
