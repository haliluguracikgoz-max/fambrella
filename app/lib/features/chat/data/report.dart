import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

enum ReportKind { message, photo, member }

enum ReportReason { harassment, sexual, child, danger, other }

/// What somebody wants us to look at. It goes to us and to nobody in the family.
@immutable
class Report {
  Report({required this.kind, required this.targetId}) : id = const Uuid().v4();

  /// Sending it again after a broken connection does not make a second one.
  final String id;
  final ReportKind kind;

  /// The message, or the member it is about.
  final String targetId;
}

/// Directly and not through the outbox: the person waits for it, and a report that lay
/// on the phone for days would be a promise we did not keep.
Future<void> sendReport(
  WidgetRef ref,
  Report report, {
  required ReportReason reason,
  required String note,
}) => ref.read(apiProvider).post('${ref.read(familyPathProvider)}/reports', {
  'id': report.id,
  'kind': report.kind.wire,
  'targetId': report.targetId,
  'reason': reason.wire,
  if (note.trim().isNotEmpty) 'note': note.trim(),
});
