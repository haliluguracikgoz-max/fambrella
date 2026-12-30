import 'package:fambrella/features/lists/data/lists_providers.dart';
import 'package:fambrella/features/lists/lists_today.dart';
import 'package:fambrella/features/lists/ui/list_screen.dart';
import 'package:fambrella/features/lists/ui/lists_screen.dart';
import 'package:fambrella/features/lists/ui/new_task_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Shopping and to-do lists.
final listsModule = FeatureModule(
  name: 'lists',
  routes: [
    GoRoute(path: '/lists', builder: (_, _) => const ListsScreen()),
    GoRoute(path: '/lists/tasks', builder: (_, _) => const NewTaskScreen()),
    GoRoute(
      path: '/lists/:id',
      builder: (_, state) => ListScreen(id: state.pathParameters['id']!),
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.daily,
      order: 40,
      icon: FbIcons.checkSquare,
      label: (l) => l.listsTitle,
      path: '/lists',
    ),
  ],
  today: TodaySource(
    items: listsToday,
    adds: [
      TodayAdd(
        order: 20,
        icon: FbIcons.checkSquare,
        label: (l) => l.listsTask,
        path: '/lists/tasks',
      ),
    ],
  ),
  // A change can be refused long after its page was closed.
  overlay: (context, ref) {
    ref.listen(listRefusalsProvider, (_, refusal) {
      final error = refusal.valueOrNull;
      if (error != null) showFbToast(context, error.text(context.l10n));
    });
    return null;
  },
);
