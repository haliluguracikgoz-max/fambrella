# source this: sets a working JDK and SDK paths for Git Bash
export JAVA_HOME="C:/Program Files/Android/Android Studio/jbr"
export ANDROID_HOME="C:/Users/$USERNAME/AppData/Local/Android/Sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="/c/src/flutter/bin:/c/Program Files/Android/Android Studio/jbr/bin:/c/Users/$USERNAME/AppData/Local/Android/Sdk/platform-tools:/c/Users/$USERNAME/AppData/Local/Android/Sdk/emulator:$PATH"
# Java cannot open its local sockets in this PC's temp folder ("Unable to establish loopback connection").
mkdir -p /c/src/fb-tmp
export JAVA_TOOL_OPTIONS="-Djdk.net.unixdomain.tmpdir=C:/src/fb-tmp"
