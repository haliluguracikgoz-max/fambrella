import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/cached_read.dart';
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
    this.personHeadline,
    this.personCard,
    this.homeBanners,
    this.questionsAtHome,
    this.mapLayer,
    this.personSettings = const [],
    this.simpleTiles = const [],
    this.simplePrompt,
    this.strip,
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

  /// What it has to say about somebody that is worth more than where they are. Null when
  /// there is nothing.
  final PersonHeadline? Function(
    BuildContext context,
    WidgetRef ref,
    Member member,
  )?
  personHeadline;

  /// What stands on the sheet of somebody instead of title, line and round buttons: my
  /// own trip while it runs. It brings the page margin at the sides and leaves 52 free at
  /// the end of its first line, where the sheet closes. Null when there is nothing.
  final Widget? Function(BuildContext context, WidgetRef ref, Member member)?
  personCard;

  /// What is urgent right now, above the map. Return only what is true at the moment.
  final List<HomeBanner> Function(WidgetRef ref)? homeBanners;

  /// The ids of the open questions "Nasılsın?" that it shows at home by itself at this
  /// moment. They get no second line there. Name only what is really on the screen: as long
  /// as something of it has not loaded, the line has to stay.
  final Set<String> Function(WidgetRef ref)? questionsAtHome;

  /// What it draws on the family map.
  final List<MapItem> Function(BuildContext context, WidgetRef ref)? mapLayer;

  /// Rows in the settings of a person.
  final List<PersonSetting> personSettings;

  /// Large tiles for the big-button interface.
  final List<SimpleTile> simpleTiles;

  /// A question that takes the upper half of the big-button interface, or null.
  final Widget? Function(BuildContext context, WidgetRef ref)? simplePrompt;

  /// Something that is going on and must not be forgotten, or null. Of all features only
  /// the most urgent strip is shown, also while nobody is signed in.
  final RunningStrip? Function(WidgetRef ref)? strip;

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
  const FeatureTab({
    required this.tab,
    required this.route,
    this.badge,
    this.isAlone,
  });

  final FbTab tab;
  final GoRoute route;

  /// How many things wait there. Shown as a dot.
  final int Function(WidgetRef ref)? badge;

  /// While this is true the page has the whole screen, without the five places below it.
  /// Back still leads to the map.
  final bool Function(WidgetRef ref)? isAlone;
}

enum MenuGroup { family, safety, app }

@immutable
class MenuEntry {
  const MenuEntry({
    required this.group,
    required this.order,
    required this.icon,
    required this.label,
    required this.path,
    this.value,
    this.warns,
    this.isVisible,
  });

  final MenuGroup group;

  /// Lower comes first. Leave gaps: 10, 20, 30.
  final int order;
  final IconData icon;
  final FbText label;

  /// Where it leads.
  final String path;

  /// Only when it answers something: "Seni 4 kişi görüyor", "2 ayar eksik".
  final String? Function(BuildContext context, WidgetRef ref)? value;

  /// Whether [value] is something to put right.
  final bool Function(WidgetRef ref)? warns;
  final bool Function(WidgetRef ref)? isVisible;
}

/// What a feature adds to "Bugün".
@immutable
class TodaySource {
  const TodaySource({
    this.items,
    this.footer,
    this.adds = const [],
    this.order = 50,
  });

  /// Entries of the day, in any order.
  final TodayItems Function(BuildContext context, WidgetRef ref)? items;

  /// Something below the list, for example "Bugün nasılsın?". It keeps the distance of
  /// [FbSpace.group] itself, because what one touches may reach into it.
  final Widget? Function(BuildContext context, WidgetRef ref)? footer;

  /// What the "+" at the top offers.
  final List<TodayAdd> adds;

  /// Of several footers the lowest comes first.
  final int order;
}

/// One thing the "+" of "Bugün" can add: an appointment, a task, a medicine.
@immutable
class TodayAdd {
  const TodayAdd({
    required this.order,
    required this.icon,
    required this.label,
    required this.path,
    this.isVisible,
  });

  /// Lower comes first. Leave gaps: 10, 20, 30.
  final int order;
  final IconData icon;

  /// The thing, not the action: "Randevu".
  final FbText label;

  /// Where it is added.
  final String path;
  final bool Function(WidgetRef ref)? isVisible;
}

/// The entries of one feature. Usually `TodayItems.from(ref.watch(…), …)`.
@immutable
class TodayItems {
  const TodayItems(
    this.items, {
    this.isLoading = false,
    this.problem,
    this.savedAt,
    this.refresh,
  });

  /// From a [cachedRead], with everything it knows about being old or missing.
  static TodayItems from<T>(
    AsyncValue<Cached<T>> read,
    List<TodayItem> Function(T data) build, {
    Future<void> Function()? refresh,
  }) {
    final cached = read.hasError ? null : read.valueOrNull;
    if (cached != null) {
      return TodayItems(
        build(cached.value),
        savedAt: cached.isOffline ? cached.at : null,
        refresh: refresh,
      );
    }
    return TodayItems(
      const [],
      isLoading: !read.hasError || read.isLoading,
      problem: read.hasError && !read.isLoading
          ? switch (read.error) {
              final ApiError error => error,
              _ => const ApiError(ApiErrorCode.unknown),
            }
          : null,
      refresh: refresh,
    );
  }

  final List<TodayItem> items;

  /// There is nothing to show yet, not even from the last time.
  final bool isLoading;

  /// Why nothing can be shown. "Bugün" says so instead of claiming a quiet day.
  final ApiError? problem;

  /// Without internet: how old [items] are.
  final DateTime? savedAt;

  /// Asks the server again.
  final Future<void> Function()? refresh;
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
    this.person,
    this.detail,
    this.people = const [],
    this.actions = const [],
    this.onTick,
    this.onTap,
  });

  /// Unique in the whole list: `dose-<id>`.
  final String id;

  /// Null for a task without a time, for what lasts all day and for what is running.
  final DateTime? at;
  final TodayStatus status;
  final String title;

  /// Only shown while it is running or lasts all day, where the others have their time.
  final IconData? icon;

  /// Whose birthday it is. The face stands where the others have their time, [icon] at
  /// the end.
  final Member? person;

  /// One line below: "1 kapsül, tok karnına".
  final String? detail;

  /// Who takes part or who asks, without the person who uses this phone.
  final List<Member> people;

  /// What one can do, shown while the entry is lit. The first is the answer one expects;
  /// a missed entry keeps only this one.
  final List<TodayAction> actions;

  /// Makes it a task: its circle was touched.
  final ValueChanged<bool>? onTick;
  final VoidCallback? onTap;
}

/// A button of an entry: "Aldım", "10 dk ertele".
@immutable
class TodayAction {
  const TodayAction(this.label, {required this.onPressed, this.isBusy = false});

  final String label;
  final VoidCallback onPressed;

  /// Still waiting for the server.
  final bool isBusy;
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
    this.needsPosition = false,
    this.needs = PhoneNeed.protection,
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
  }) : isQuick = false,
       needsPosition = false,
       needs = PhoneNeed.nothing;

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

  /// Not offered while nobody may see exactly where this person is.
  final bool needsPosition;

  /// Not offered while the phone of this person would not hear of it.
  final PhoneNeed needs;

  bool showsFor(FamilyState family, Member member) =>
      isVisible?.call(family, member) ??
      (member.isActive && !family.isMe(member));
}

/// What has to work on the phone of somebody so that an action reaches them.
enum PhoneNeed {
  /// Gets through to every phone, like a call.
  nothing,

  /// Fambrella is not off on it, see [Presence.isOff].
  app,

  /// The person has not switched the protection off either.
  protection;

  bool isMetBy(Presence? presence) => switch (this) {
    nothing => true,
    app => !(presence?.isOff ?? false),
    protection => presence?.state != PresenceState.paused,
  };
}

/// Stands on the sheet of a person instead of "Zeynep yolda" and the line below it.
@immutable
class PersonHeadline {
  const PersonHeadline({
    required this.title,
    required this.rank,
    this.line,
    this.link,
  });

  /// "Zeynep 18:25 gibi evde"
  final String title;

  /// "900 m kaldı · 1 dk önce"
  final String? line;

  /// Where it leads, for example to the trip.
  final String? link;

  /// Of several the highest is shown. Leave gaps: 10 for a trip, 20, 30.
  final int rank;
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

/// A line under the clock of every page that leads back to what is going on: "SOS açık ·
/// 1:24". The pages make room for it without knowing of it.
@immutable
class RunningStrip {
  const RunningStrip({
    required this.priority,
    required this.label,
    required this.spoken,
    required this.path,
    this.isAt,
  });

  /// Red for [HomeBannerPriority.sos], otherwise in the colour of buttons.
  final HomeBannerPriority priority;

  /// Asked every second, so it may count.
  final String Function(FbFormat format) label;

  /// The same without what changes every second.
  final FbText spoken;

  /// Where it leads.
  final String path;

  /// The pages that say the same themselves. Without it only [path].
  final bool Function(String path)? isAt;

  bool isVisibleAt(String path) => !(isAt?.call(path) ?? path == this.path);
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

  /// Usually one of the rights: `(f, m) => f.canEdit(m, Editable.safety)`.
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
