import 'package:collection/collection.dart';
import 'package:fambrella/features/meds/data/med.dart';
import 'package:fambrella/features/meds/data/meds_providers.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:uuid/uuid.dart';

/// Changes to medicines. They go to the server at once and say so when they cannot,
/// because a plan that one believes to be saved and that never rings is worse than none.
/// Lives as long as the app, so that an end can still be taken back when its page is
/// closed.
final medEditsProvider = Provider<MedEdits>(MedEdits.new);

class MedEdits {
  MedEdits(this._ref);

  final Ref _ref;

  String get _path => '${_ref.read(familyPathProvider)}/meds';

  /// [startsToday]: nobody chose a first day. Then the server takes the day it is where
  /// the person is, who may be abroad.
  Future<void> add(Med med, {required bool startsToday}) async {
    final json = {'id': med.id, 'memberId': med.memberId, ...med.toJson()};
    if (startsToday) json.remove('startDate');
    await _ref.read(apiProvider).post(_path, json);
    await _refresh();
  }

  /// Sends only what is different. Somebody else may have changed the rest meanwhile.
  Future<void> change(Med before, Med after) async {
    final old = before.toJson();
    final changes = {
      for (final MapEntry(:key, :value) in after.toJson().entries)
        if (!_equal.equals(old[key], value)) key: value,
    };
    if (changes.isEmpty) return;
    await _ref.read(apiProvider).patch('$_path/${before.id}', changes);
    await _refresh();
  }

  static const _equal = DeepCollectionEquality();

  /// "Kutu yenilendi". Counts once, however often the request arrives.
  Future<Med> refill(String medId, double added) async {
    final json = await _ref.read(apiProvider).post('$_path/$medId/restock', {
      'id': const Uuid().v4(),
      'add': added,
    });
    await _refresh();
    return Med.fromJson(json! as Json);
  }

  Future<void> end(Med med) => _setActive(med, isActive: false);
  Future<void> resume(Med med) => _setActive(med, isActive: true);

  Future<void> _setActive(Med med, {required bool isActive}) async {
    await _ref.read(apiProvider).patch('$_path/${med.id}', {
      'active': isActive,
    });
    await _refresh();
  }

  Future<void> delete(Med med) async {
    await _ref.read(apiProvider).delete('$_path/${med.id}');
    await _refresh();
  }

  /// So that the page one comes back to is already right. The phones hear of it too.
  Future<void> _refresh() => Future.wait([
    _ref.read(medsProvider.notifier).refresh(),
    _ref.read(dosesProvider.notifier).refresh(),
  ]);
}
