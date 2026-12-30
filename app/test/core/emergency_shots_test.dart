import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

/// The two shapes all emergencies are made of, see `docs/SCREENS.md`, "The emergency
/// language". Look at `build/shots/emergency/_sheet.png`.
void main() {
  shotGroup('emergency', columns: 6);

  const looks = [Look.tr, Look.trDark, Look.ar, Look.deLarge, Look.trHuge];

  FbShelterPerson person(String name, int color, FbPersonState state) =>
      FbShelterPerson(id: name, name: name, colorIndex: color, state: state);

  Widget page(BuildContext context, List<Widget> children) => Scaffold(
    backgroundColor: context.colors.ground,
    body: Padding(
      padding: const EdgeInsets.all(10),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: children,
      ),
    ),
  );

  Widget disc(
    BuildContext context, {
    required Color color,
    Color? ring,
    required Widget child,
  }) => Container(
    width: FbShelter.size,
    height: FbShelter.size,
    alignment: Alignment.center,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      color: color,
      border: ring == null ? null : Border.all(color: ring, width: 4),
    ),
    child: child,
  );

  shotWidget(
    'emergency',
    'faces',
    (context) => page(context, [
      FbShelter(
        people: [
          person('Ayşe', 0, FbPersonState.coming),
          person('Mehmet', 1, FbPersonState.seen),
          person('Can', 3, FbPersonState.reached),
          person('Nermin', 4, FbPersonState.waiting),
          person('Kemal', 5, FbPersonState.textMessage),
        ],
        onTap: (_) {},
        child: disc(
          context,
          color: context.colors.sosSoft,
          ring: context.colors.sos,
          child: Text(
            '1:24',
            textScaler: TextScaler.noScaling,
            style: context.type.display
                .copyWith(fontSize: 64, height: 1)
                .tabular
                .tinted(context.colors.sosText),
          ),
        ),
      ),
      FbShelter(
        people: [
          person('Zeynep', 2, FbPersonState.ringing),
          person('Can', 3, FbPersonState.seen),
          person('Kemal', 5, FbPersonState.notReached),
        ],
        child: disc(
          context,
          color: context.colors.action,
          child: Icon(
            FbIconsFill.siren,
            size: 56,
            color: context.colors.onAction,
          ),
        ),
      ),
    ]),
    looks: looks,
  );

  shotWidget(
    'emergency',
    'many faces',
    (context) => page(context, [
      for (final count in [7, 12])
        FbShelter(
          people: [
            for (var i = 0; i < count; i++)
              person('MZCNKEBALTRS'[i], i % 8, FbPersonState.ok),
          ],
          child: FbHoldButton(
            label: 'SOS',
            size: FbShelter.size,
            onHeld: () {},
            child: Text(
              'SOS',
              textScaler: TextScaler.noScaling,
              style: context.type.display
                  .copyWith(fontSize: 60, height: 1)
                  .tinted(context.colors.onSos),
            ),
          ),
        ),
    ]),
    looks: const [Look.tr],
  );

  shotWidget(
    'emergency',
    'held',
    (context) => page(context, [
      FbHoldBar('Güvendeyim', onHeld: () {}),
      FbHoldBar('Güvendeyim', key: const ValueKey('held'), onHeld: () {}),
      FbHoldBar('Güvendeyim', key: const ValueKey('tapped'), onHeld: () {}),
      FbButton('Geliyorum', tall: true, onPressed: () {}),
      FbButton.outline(
        'Ara',
        tall: true,
        icon: FbIcons.phone,
        onPressed: () {},
      ),
      FbButton.emergency('Yardım çağır', tall: true, onPressed: () {}),
    ]),
    looks: const [Look.tr, Look.trDark, Look.ar],
    act: (tester) async {
      await tester.tap(find.byKey(const ValueKey('tapped')));
      final finger = await tester.startGesture(
        tester.getCenter(find.byKey(const ValueKey('held'))),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 1100));
      addTearDown(finger.up);
    },
  );

  shotWidget(
    'emergency',
    'danger',
    (context) => FbAlertPage(
      tone: FbAlertTone.danger,
      top: const FbAlertFace(name: 'Zeynep', colorIndex: 2),
      title: switch (context.language) {
        FbLanguage.ar => 'زينب تحتاج إلى مساعدة',
        FbLanguage.de => 'Zeynep braucht Hilfe',
        _ => 'Zeynep yardım istiyor',
      },
      line: 'Evden 1,2 km · Şimdi',
      actions: [
        FbButton('Geliyorum', tall: true, onPressed: () {}),
        FbButton.outline(
          'Ara',
          tall: true,
          icon: FbIcons.phone,
          onPressed: () {},
        ),
        FbButton.quiet('Acil çağrı 112', expand: true, onPressed: () {}),
      ],
    ),
    looks: looks,
    statusBar: true,
  );

  shotWidget(
    'emergency',
    'question',
    (context) => FbAlertPage(
      tone: FbAlertTone.question,
      top: const FbAlertFace(name: 'Ayşe', colorIndex: 0),
      title: 'Ayşe sana sesleniyor',
      line: 'Beni ara',
      actions: [FbButton('Buradayım', tall: true, onPressed: () {})],
    ),
    looks: looks,
    statusBar: true,
  );

  shotWidget(
    'emergency',
    'timer',
    (context) => FbAlertPage(
      tone: FbAlertTone.question,
      title: '1:42',
      line: 'sonra Mehmet ve Nermin haber alacak',
      below: const Row(
        mainAxisAlignment: MainAxisAlignment.center,
        spacing: 8,
        children: [
          FbAlertFace(name: 'Mehmet', colorIndex: 1, size: 56),
          FbAlertFace(name: 'Nermin', colorIndex: 4, size: 56),
        ],
      ),
      actions: [
        FbButton('İyiyim', tall: true, onPressed: () {}),
        FbButton.outline('15 dakika daha', tall: true, onPressed: () {}),
      ],
    ),
    looks: const [Look.tr, Look.trHuge],
    statusBar: true,
  );
}
