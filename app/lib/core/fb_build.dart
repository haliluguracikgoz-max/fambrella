/// What a build may leave out, see `docs/NATIVE.md`, "Build switches".
///
/// Google Play forbids code that is only switched off by a server, so these are constants:
/// `--dart-define=FB_HEALTH=false`. Gradle reads the same definitions for manifests and
/// resources. A feature behind a switch that is off registers nothing at all: no route,
/// tile, row, banner or text.
abstract final class FbBuild {
  /// Medicines, health card, mood.
  static const health = bool.fromEnvironment('FB_HEALTH', defaultValue: true);

  /// Sending an emergency as SMS by itself. Without it the finished message opens in the
  /// SMS app.
  static const sendSms = bool.fromEnvironment(
    'FB_SEND_SMS',
    defaultValue: true,
  );

  /// The service that keeps the connection all day.
  static const specialUse = bool.fromEnvironment(
    'FB_SPECIAL_USE',
    defaultValue: true,
  );

  /// The paid plan. Without it no screen says a word about "Fambrella Plus", and nothing
  /// can be bought.
  static const plus = bool.fromEnvironment('FB_PLUS', defaultValue: true);
}
