# Keep kotlinx.serialization generated serializers used by :core.
-keepattributes *Annotation*, InnerClasses
-keepclassmembers class io.github.lifttracker.core.model.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
