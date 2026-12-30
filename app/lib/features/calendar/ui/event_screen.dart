import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class EventScreen extends StatelessWidget {
  const EventScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) => FbPage(
    title: context.l10n.calendarEventTitle,
    body: const SizedBox.shrink(),
  );
}
