import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class CalendarScreen extends StatelessWidget {
  const CalendarScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.calendarTitle, body: const SizedBox.shrink());
}
