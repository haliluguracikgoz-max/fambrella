import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// The address of a person: home with this person lit. It leads there from wherever
/// somebody is and is never seen itself, so that back does not lead to it either. With
/// the big buttons there is no map, there it leads to the page of the person.
class LightSomebody extends ConsumerStatefulWidget {
  const LightSomebody._(this.id);

  final String id;

  static Page<void> page(GoRouterState state, String id) =>
      CustomTransitionPage(
        key: state.pageKey,
        opaque: false,
        transitionDuration: Duration.zero,
        reverseTransitionDuration: Duration.zero,
        transitionsBuilder: (_, _, _, child) => child,
        child: LightSomebody._(id),
      );

  @override
  ConsumerState<LightSomebody> createState() => _LightSomebodyState();
}

class _LightSomebodyState extends ConsumerState<LightSomebody> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (ref.read(stageProvider) == AppStage.simple) {
        context.pushReplacement(Links.person(widget.id));
        return;
      }
      ref.read(litMemberProvider.notifier).light(widget.id);
      context.go(Links.home);
    });
  }

  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}
