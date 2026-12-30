import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/fb_build.dart';
import 'package:fambrella/domain/sharing/shares.dart';

/// Every address inside the app that more than one feature uses.
///
/// The ones with an id are the contract with server, notifications, widgets and
/// website, see `docs/api/device.md` "Links". Each is owned by exactly one feature.
abstract final class Links {
  // Tabs.
  static const home = '/home';
  static const messages = '/chat';
  static const today = '/today';
  static const menu = '/menu';

  // Before somebody is inside.
  static const opening = '/opening';
  static const welcome = '/welcome';
  static const signIn = '/sign-in';

  /// Name, creating or joining a family, permissions.
  static const start = '/start';

  /// These three belong to the first minutes, and to whoever comes into one more family.
  static const newFamily = '/start/new';
  static const joinFamily = '/start/code';

  /// Who sees me in the family on screen, right after joining.
  static const startSharing = '/start/sharing';

  /// The big-button interface. `gate` leads everybody who uses it to its pages.
  static const simple = '/simple';

  /// What the open page [path] shows, as an address of the contract: the big
  /// `/simple/chat/1` is `/chat/1`.
  static String standsFor(String path) =>
      path.startsWith('$simple/') ? path.substring(simple.length) : path;

  /// The SOS tab: the big button, silent SOS and the emergency number.
  static const emergency = '/emergency';

  /// Where a silent SOS begins.
  static const silentSos = '/emergency/silent';

  /// Trying the button without alarming anybody.
  static const sosPractice = '/emergency/practice';

  /// The countdown after a crash, tried without alarming anybody.
  static const crashDrill = '/emergency/crash';

  /// Who gets a silent SOS. Asks for the lock of the phone by itself. Whatever leads
  /// there says the same to everybody, never what was chosen.
  static const silentSosPeople = '/emergency/silent/people';

  /// Calling somebody whose phone is on silent. Without an [id] the page asks for whom.
  static String siren([String? id]) => id == null ? '/siren' : '/siren?to=$id';

  /// The map with that person lit. What the family knows about them stands at [person].
  static String member(String id) => '/member/$id';

  /// Where somebody was today, or on the day of [at], with what they did then lit.
  static String memberHistory(String id, {DateTime? at}) =>
      '/member/$id/history${at == null ? '' : '?at=${timeToJson(at)}'}';
  static String sos(String id) => '/sos/$id';
  static String checkin(String id) => '/checkins/$id';

  /// Asks everybody how they are the moment it opens, so only a tap may lead there. No
  /// link from outside: it rings on every phone of the family.
  static const askEverybody = '/ask';
  static String chat(String conversationId) => '/chat/$conversationId';
  static String med(String id) => '/meds/$id';
  static String event(String id) => '/calendar/$id';
  static String list(String id) => '/lists/$id';
  static String place(String id) => '/places/$id';
  static String trip(String id) => '/trips/$id';

  /// Where to, and who may see it. With [placeId] the goal is chosen already.
  static String setOff({String? placeId}) =>
      placeId == null ? '/trips/new' : '/trips/new?place=$placeId';

  /// Choosing a point by moving the map under a pin. Answers with a `GeoPoint`:
  /// `await context.push<GeoPoint>(Links.pointOnMap)`.
  static const pointOnMap = '/places/point';
  static String timer(String id) => '/timers/$id';
  static String invite(String code) => '/i/$code';

  /// The code when [path] is an invitation, otherwise null.
  static String? inviteIn(String path) =>
      RegExp(r'^/i/([0-9A-Za-z]{4,12})$').firstMatch(path)?.group(1);
  static const mood = '/mood';
  static const protection = '/protection';

  /// Who sees me. The ongoing notification opens it.
  static const sharing = '/sharing';

  /// How one person sees me, or everybody. [mode] is chosen from the start instead of
  /// what counts now.
  static String sharingWith(String? memberId, {ShareMode? mode}) =>
      '/sharing/${memberId ?? 'all'}${mode == null ? '' : '?mode=${mode.name}'}';

  /// Where I am signed in.
  static const devices = '/devices';
  static const settings = '/settings';

  /// One's own health card. In a build without health the emergency card: name and
  /// emergency contacts.
  static const health = '/health';

  /// Asks once whether health data may be stored. Answers with a `bool`, see
  /// `ensureHealthConsent`.
  static const healthConsent = '/consent/health';

  /// The yearly subscription: what it costs, buying it, how long it lasts. Whoever has
  /// none any more finds the whole app here. Only when `FbBuild.billing` is on.
  static const licence = '/licence';

  /// Our own words about the position, directly before Android asks. The only page that
  /// may call `fix(Guard.location)` and `fix(Guard.backgroundLocation)`. Answers with a
  /// `bool`: `await context.push<bool>(Links.locationDisclosure)`.
  static const locationDisclosure = '/location-disclosure';

  /// The same before Android asks for sending SMS: the only page that may call
  /// `fix(Guard.sms)`. Answers with a `bool`.
  static const smsDisclosure = '/sms-disclosure';

  /// Everybody in the family on screen.
  static const family = '/family';

  /// Adding somebody to the family, for example from the "+" of the canopy.
  static const inviteSomebody = '/family/invite';

  /// The invitation of a member a place is kept for, or by its own id one without a name.
  static String invitation(String id) => '$inviteSomebody/$id';

  /// Who takes over a family whose founder deletes the account. Answers with `true` when
  /// it is in other hands or deleted: `await context.push<bool>(Links.handover(id))`.
  static String handover(String familyId) => '/family/handover/$familyId';

  /// Number, close contacts and settings of a person. Where they are says [member].
  static String person(String id) => '/family/person/$id';

  static bool isTab(String path) =>
      const {home, messages, emergency, today, menu}.contains(path);

  static final _known = [
    RegExp(r'^/(home|today|health|protection|sharing|devices|family)$'),
    RegExp(r'^/member/[\w-]{1,64}(/history)?$'),
    RegExp(r'^/family/person/[\w-]{1,64}$'),
    RegExp(
      r'^/(sos|checkins|chat|calendar|lists|places|trips|timers)/[\w-]{1,64}$',
    ),
    if (FbBuild.health) RegExp(r'^/(consent/health|mood|meds/[\w-]{1,64})$'),
    if (FbBuild.billing) RegExp(r'^/licence$'),
    RegExp(r'^/i/[0-9A-Za-z]{4,12}$'),
  ];

  /// Whether a notification or a widget may lead to [path].
  static bool isKnown(String path) =>
      _known.any((pattern) => pattern.hasMatch(path));

  /// Reads a link from outside: `fambrella://sos/1`, `https://<site>/sos/1` or
  /// `/sos/1`. Null for everything that is not ours.
  static String? parse(String text, {required String siteHost}) {
    final uri = Uri.tryParse(text.trim());
    if (uri == null) return null;
    final String path;
    if (uri.scheme == 'fambrella') {
      path = uri.host.isEmpty ? uri.path : '/${uri.host}${uri.path}';
    } else if (uri.scheme == 'https' && uri.host == siteHost) {
      path = uri.path;
    } else if (!uri.hasScheme && !uri.hasAuthority) {
      path = uri.path;
    } else {
      return null;
    }
    final clean = path.length > 1 && path.endsWith('/')
        ? path.substring(0, path.length - 1)
        : path;
    return isKnown(clean) ? clean : null;
  }

  /// The family a notification comes from: `fambrella://checkins/1?family=2`. Null when
  /// the link does not say.
  static String? familyIn(String text) =>
      _family.firstMatch(Uri.tryParse(text.trim())?.query ?? '')?.group(1);
  static final _family = RegExp(r'(?:^|&)family=([\w-]{1,64})(?:&|$)');

  /// The same the other way round.
  static String of(String path, {required String? family}) =>
      family == null ? path : '$path?family=$family';
}
