import 'package:fambrella/features/lists/data/lists_providers.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// One list of the family.
class ListScreen extends ConsumerWidget {
  const ListScreen({required this.id, this.isWriting = false, super.key});

  final String id;

  /// Somebody has come to write something down for today.
  final bool isWriting;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final list = ref.watch(listProvider(id));
    final kind = list.valueOrNull?.value.kind;
    final usual = kind == null ? null : ref.watch(suggestionsProvider(kind));
    return ListPage(
      list: list,
      writer: ref.watch(listWriterProvider),
      onRefresh: ref.read(listsProvider.notifier).refresh,
      usual: usual?.valueOrNull?.value ?? const [],
      isWriting: isWriting,
    );
  }
}
