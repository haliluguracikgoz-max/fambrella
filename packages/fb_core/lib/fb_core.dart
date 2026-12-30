/// The native core of Fambrella as the app sees it.
///
/// Everything that must work while the app is closed (the permanent connection,
/// notifications, reminders, the queue) runs natively and does not need this
/// library. The app only hands over the session and listens.
library;

export 'src/events.dart';
export 'src/fb_core.dart';
export 'src/guards.dart';
export 'src/link.dart';
export 'src/session.dart';
