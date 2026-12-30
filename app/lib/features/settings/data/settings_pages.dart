/// The pages below `Links.settings`. Only this feature leads to them.
abstract final class SettingsPages {
  static const me = '/settings/me';
  static const notifications = '/settings/notifications';
  static const privacy = '/settings/privacy';
  static const delete = '/settings/delete';
  static const about = '/settings/about';
  static const licences = '/settings/licences';
  static const help = '/settings/help';

  static String licence(String package) =>
      '$licences/${Uri.encodeComponent(package)}';
}
