import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/modules/modules.dart';

/// The shopping list behind which a silent SOS runs, by the id of the SOS. It lives only
/// in memory, but everything can be done with it that can be done with a real one: a list
/// that does not answer would give itself away.
final silentListProvider =
    NotifierProvider.family<SilentList, FamilyList, String>(SilentList.new);

class SilentList extends FamilyNotifier<FamilyList, String> {
  /// What speaks to the person in danger, in the order in which it sinks into the basket:
  /// sent, seen, somebody is coming.
  static const _signs = ['milk', 'bread', 'eggs'];

  /// So that one can count along when several come at once.
  static const _between = Duration(milliseconds: 700);

  late FamilyList _asBought;
  bool _isTelling = false;

  @override
  FamilyList build(String arg) {
    ref.listen(ownSosProvider, (before, now) {
      final news = now.valueOrNull;
      if (news == null || news.id != arg) return;
      final old = before?.valueOrNull;
      if (old?.id == arg && _newsOf(old!) == _newsOf(news)) return;
      unawaited(_tell());
    });
    // Not watched: in another language it would begin anew.
    final l10n = FbFormat(ref.read(languageProvider)).l10n;
    final now = clock.now();
    final things = [
      ('milk', l10n.sosListMilk, l10n.sosListTwoLitres),
      ('bread', l10n.sosListBread, '2'),
      ('eggs', l10n.sosListEggs, '10'),
      ('tomatoes', l10n.sosListTomatoes, l10n.sosListOneKilo),
      ('cheese', l10n.sosListCheese, l10n.sosListHalfKilo),
      ('tea', l10n.sosListTea, null),
      ('soap', l10n.sosListSoap, null),
    ];
    _asBought = FamilyList(
      id: arg,
      kind: ListKind.shopping,
      title: l10n.sosListTitle,
      changedAt: now,
      items: [
        for (final (i, (id, text, amount)) in things.indexed)
          ListItem(
            id: id,
            text: text,
            amount: amount,
            position: i + 1,
            changedAt: now,
          ),
      ],
    );
    return _signs.take(_reached).fold(_asBought, _sink);
  }

  /// How many of the three are true right now.
  int get _reached {
    final sos = ref.read(ownSosProvider).valueOrNull;
    if (sos == null || sos.id != arg) return 0;
    if (sos.coming.isNotEmpty) return 3;
    if (sos.seen.isNotEmpty) return 2;
    return sos.stage == SosStage.sending ? 0 : 1;
  }

  static (SosStage, int, int) _newsOf(SosProgress sos) =>
      (sos.stage, sos.seen.length, sos.coming.length);

  /// What the person, or somebody else with this phone, does with the list.
  void write(ListWrite write) =>
      state = [state].after(write).firstOrNull ?? state;

  /// With every piece of news the three say the truth again, whatever has been done with
  /// them meanwhile: taken out of the basket, put in by hand or off the list.
  Future<void> _tell() async {
    if (_isTelling) return;
    _isTelling = true;
    for (var i = 0; i < _signs.length; i++) {
      final isIn = state.item(_signs[i])?.isDone;
      if (i < _reached) {
        if (isIn ?? false) continue;
        state = _sink(state, _signs[i]);
      } else {
        if (isIn != true) continue;
        state = _change(state, _signs[i], isDone: false);
      }
      await Future<void>.delayed(_between);
    }
    _isTelling = false;
  }

  FamilyList _sink(FamilyList list, String id) =>
      _change(list, id, isDone: true);

  /// Puts it back on the list if it is no longer there.
  FamilyList _change(FamilyList list, String id, {required bool isDone}) {
    // Later than everything that is in the basket, which puts it on top.
    var at = clock.now();
    for (final item in list.done) {
      if (!item.doneAt!.isBefore(at)) {
        at = item.doneAt!.add(const Duration(milliseconds: 1));
      }
    }
    final thing = (list.item(id) ?? _asBought.item(id)!).said({
      'done': isDone,
      'at': timeToJson(at),
    });
    return list.copyWith(
      items: list.item(id) == null
          ? [thing, ...list.items]
          : [for (final item in list.items) item.id == id ? thing : item],
    );
  }
}
