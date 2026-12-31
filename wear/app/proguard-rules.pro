# Libraries bring their own rules. Ours are plain Kotlin that nothing reaches by name,
# except what the manifest names, and the Android plugin keeps that by itself.

# Readable crash reports.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
