/// What the app needs from the phone to do its job.
enum Guard {
  notifications,

  /// The position while the app is used, exact and not approximate.
  location,

  /// The position while the app is closed. Asks for nothing but that, so
  /// [location] has to come first, and our own explanation in between.
  backgroundLocation,
  exactAlarm,
  fullScreen,
  silentOverride,

  /// Freedom from battery limits. Without it Android cuts the connection while
  /// the phone lies still, and then no siren rings: this one is required.
  battery,
  motion,
  sms,

  /// Android leaves the app alone when nobody opens it for months. Otherwise it
  /// takes the permissions away, and the phone falls silent. Required too.
  unused,
}

/// Whether a [Guard] is in order.
enum GuardState {
  ok,
  missing,

  /// This phone does not have it, for example SMS on a tablet.
  unavailable,
}

/// What `fix` will do next, so that the app can explain it before.
enum GuardStep {
  /// Nothing is left to do.
  none,

  /// Android asks in a dialog.
  dialog,

  /// A settings screen of Android opens.
  settings,

  /// A settings screen of the phone's maker opens, for example "Autostart".
  maker,
}
