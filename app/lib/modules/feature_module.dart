import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/map/map_items.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

/// A text in the language of the moment: `(l) => l.medsTitle`.
typedef FbText = String Function(L10n l10n);

/// Everything a feature adds to the app.
///
/// Each feature has one, in `features/<name>/<name>_module.dart`. Shared screens (home,
/// person, Bugün, menu, settings of a person, big buttons) collect what all modules
/// offer, so nobody has to edit a shared file.
@immutable
class FeatureModule {
  const FeatureModule({
    required this.name,
    this.routes = const [],
    this.tab,
    this.menu = const [],
    this.today,
    this.personActions = const [],
    this.homeBanners,
    this.mapLayer,
    this.personSettings = const [],
    this.simpleTiles = const [],
    this.simplePrompt,
    this.overlay,
    this.onStart,
    this.onSignedIn,
    this.onSignedOut,
  });

  final String name;

  /// Full-screen pages above the tabs. Sub-pages may be nested or listed.
  final List<RouteBase> routes;

  /// The first page of a tab. Only `home`, `chat`, `sos` and `today` have one.
  final FeatureTab? tab;

  /// Rows in "Menü".
  final List<MenuEntry> menu;

  /// What it adds to "Bugün".
  final TodaySource? today;

  /// What one can do with a person, on the map sheet and on the person page.
  final List<PersonAction> personActions;

  /// What is urgent right now, above the map. Return only what is true at the moment.
  final List<HomeBanner> Function(WidgetRef ref)? homeBanners;

  /// What it draws on the family map.
  final List<MapItem> Function(BuildContext context, WidgetRef ref)? mapLayer;

  /// Rows in the settings of a person.
  final List<PersonSetting> personSettings;

  /// Large tiles for the big-button interface.
  final List<SimpleTile> simpleTiles;

  /// A question that takes the upper half of the big-button interface, or null.
  final Widget? Function(BuildContext context, WidgetRef ref)? simplePrompt;

  /// Lies above every page while somebody is signed in, for example the light at the
  /// edge of the screen during an SOS. Return null when there is nothing.
  final Widget? Function(BuildContext context, WidgetRef ref)? overlay;

  /// When the app opens and somebody is signed in, and right after signing in.
  final Future<void> Function(Ref ref)? onStart;

  /// Only right after signing in on this phone, before [onStart].
  final Future<void> Function(Ref ref)? onSignedIn;

  /// Forget everything about the person. Cached reads, the outbox, `user.` settings
  /// and saved photos are cleared anyway.
  final Future<void> Function(Ref ref)? onSignedOut;
}

enum FbTab { family, messages, sos, today, menu }

@immutable
class FeatureTab {
  const FeatureTab({required this.tab, required this.route, this.badge});

  final FbTab tab;
  final GoRoute route;

  /// How many things wait there. Shown as a dot.
  final int Function(WidgetRef ref)? badge;
}

enum MenuGroup { family, safety, daily, app }

@immutable
class MenuEntry {
  const MenuEntry({
    required this.group,
    required this.order,
    required this.icon,
    required this.label,
    required this.path,
    this.value,
    this.isVisible,
  });

  final MenuGroup group;

  /// Lower comes first. Leave gaps: 10, 20, 30.
  final int order;
  final IconData icon;
  final FbText label;

  /// Where it leads.
  final String path;

  /// A short state at the end of the row: "2 yer".
  final String? Function(BuildContext context, WidgetRef ref)? value;
  final bool Function(WidgetRef ref)? isVisible;
}

/// What a feature adds to "Bugün".
@immutable
class TodaySource {
  const TodaySource({this.items, this.footer, this.order = 50});

  /// Entries of the day, in any order.
  final TodayItems Function(BuildContext context, WidgetRef ref)? items;

  /// Something below the list, for example "Bugün nasılsın?".
  final Widget? Function(BuildContext context, WidgetRef ref)? footer;

  /// Of several footers the lowest comes first.
  final int order;
}

@immutable
class TodayItems {
  const TodayItems(this.items, {this.isLoading = false, this.problem});

  const TodayItems.loading() : this(const [], isLoading: true);

  final List<TodayItem> items;
  final bool isLoading;
  final ApiError? problem;
}

enum TodayStatus {
  /// Still to come.
  open,

  /// Needs me now: a dose that is due, a question.
  due,

  /// Is going on: a trip, a timer. Stands above the list, without a time.
  running,

  /// Taken, over, ticked.
  done,

  /// Nobody answered in time. Keeps its buttons and never folds away.
  missed,
}

/// One entry of the list of the day. It says what it is; "Bugün" decides what is lit,
/// what is folded and how it looks, so that all entries look alike.
@immutable
class TodayItem {
  const TodayItem({
    required this.id,
    required this.title,
    this.at,
    this.status = TodayStatus.open,
    this.icon,
    this.detail,
    this.people = const [],
    this.actions,
    this.onTick,
    this.onTap,
  });

  /// Unique in the whole list: `dose-<id>`.
  final String id;

  /// Null for a task without a time and for what is running.
  final DateTime? at;
  final TodayStatus status;
  final String title;

  /// Only shown while it is running, where the others have their time.
  final IconData? icon;

  /// One line below: "1 kapsül, tok karnına".
  final String? detail;

  /// Who takes part, without the person who uses this phone.
  final List<Member> people;

  /// `FbButton`s with `dense: true` for the entry that is lit or missed. The first is
  /// the filled one, the others are quiet.
  final List<Widget> Function(BuildContext context)? actions;

  /// For a task without a time: its circle was touched.
  final ValueChanged<bool>? onTick;
  final VoidCallback? onTap;
}

/// Something one can do with a person.
@immutable
class PersonAction {
  /// One of the round buttons. The first five are shown.
  const PersonAction.quick({
    required this.order,
    required this.icon,
    required this.label,
    required this.onPressed,
    this.isVisible,
  }) : isQuick = true,
       value = null;

  /// A row below them: medicines, history, trips.
  const PersonAction.row({
    required this.order,
    required this.icon,
    required this.label,
    required this.onPressed,
    this.value,
    this.isVisible,
  }) : isQuick = false;

  final bool isQuick;

  /// Lower comes first. Leave gaps: 10, 20, 30.
  final int order;
  final IconData icon;
  final FbText label;
  final void Function(BuildContext context, WidgetRef ref, Member member)
  onPressed;

  /// A short state at the end of the row.
  final String? Function(BuildContext context, WidgetRef ref, Member member)?
  value;

  /// Without a rule: for everybody who has joined, except oneself.
  final bool Function(FamilyState family, Member member)? isVisible;

  bool showsFor(FamilyState family, Member member) =>
      isVisible?.call(family, member) ??
      (member.isActive && !family.isMe(member));
}

/// The most urgent first.
enum HomeBannerPriority { sos, question, running, protection, offline }

@immutable
class HomeBanner {
  const HomeBanner({
    required this.id,
    required this.priority,
    required this.builder,
    this.at,
  });

  final String id;
  final HomeBannerPriority priority;

  /// Usually an `FbBanner` with `floating: true`.
  final WidgetBuilder builder;

  /// Among equals the newest comes first.
  final DateTime? at;
}

/// Rows for the settings of a person.
@immutable
class PersonSetting {
  const PersonSetting({
    required this.group,
    required this.order,
    required this.builder,
    required this.isVisible,
  });

  final PersonSettingGroup group;

  /// Lower comes first. Leave gaps: 10, 20, 30.
  final int order;

  /// An `FbRow`, `FbSwitchRow` or `FbChoiceRow`.
  final Widget Function(BuildContext context, WidgetRef ref, Member member)
  builder;

  /// Usually one of the rights in [FamilyState]: `(f, m) => f.canEditSafety(m)`.
  final bool Function(FamilyState family, Member member) isVisible;
}

enum PersonSettingGroup { profile, sharing, safety, health, role }

/// A tile of the big-button interface, full width and at least 96 high.
@immutable
class SimpleTile {
  const SimpleTile({
    required this.order,
    required this.icon,
    required this.label,
    required this.onPressed,
    this.isEmergency = false,
    this.detail,
    this.isVisible,
  });

  final int order;
  final IconData icon;
  final FbText label;
  final void Function(BuildContext context, WidgetRef ref) onPressed;

  /// Red, and has to be held. Only for help.
  final bool isEmergency;

  /// A second line: "08:00, 1 tablet".
  final String? Function(BuildContext context, WidgetRef ref)? detail;
  final bool Function(WidgetRef ref)? isVisible;
}

/// All modules, set by the app.
final featureModulesProvider = Provider<List<FeatureModule>>((ref) => const []);
