import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';

import '../support/shots.dart';

/// The hard cases: the longest words, the longest names, a family of twelve.
void main() {
  shotGroup('words', columns: 6);

  const looks = [
    Look.tr,
    Look.trDark,
    Look.trLarge,
    Look.ar,
    Look.deLarge,
    Look.trHuge,
  ];
  final family = [
    for (final (i, name) in const [
      'Mehmet',
      'Maximilian-Alexander',
      'Büyükanneannem Nermin',
      'Can',
      'Kemal',
      'Zeynep',
      'Selin',
      'Burak',
      'Elif',
      'Hasan',
      'Nur',
      'Ayşe',
    ].indexed)
      (name: name, colorIndex: i % 8, photoUrl: null as String?),
  ];

  shotWidget(
    'words',
    'rows',
    (context) {
      final values = [
        ('Bildirimler', 'Açık'),
        ('Üsküdar Kuzguncuk Ortaokulu', '1,2 km'),
        ('Benachrichtigungen', 'Jeden Tag um 08:30 Uhr'),
      ];
      return Scaffold(
        body: SafeArea(
          child: ListView(
            children: [
              FbGroup(
                children: [
                  for (final (title, value) in values)
                    FbRow(
                      icon: FbIcons.bell,
                      title: title,
                      value: value,
                      onTap: () {},
                    ),
                  FbRow(
                    icon: FbIcons.shieldCheck,
                    title: 'Koruma durumu',
                    value: '2 ayar eksik',
                    valueColor: context.colors.warn,
                    onTap: () {},
                  ),
                ],
              ),
              const SizedBox(height: 20),
              FbGroup.people(
                children: [
                  for (final (title, count) in const [
                    ('Pazar kahvaltısı', 1),
                    ('Büyükanneannem Nermin ile Kuzguncuk', 5),
                    ('Akşam yemeği', 12),
                  ])
                    FbRow(
                      leading: FbTimeCircle(count: count),
                      title: title,
                      subtitle: '30 Aralık Çarşamba',
                      trailing: FbAvatarStack(
                        people: family.take(count).toList(),
                      ),
                      onTap: () {},
                    ),
                ],
              ),
              const SizedBox(height: 12),
              FbTimeRow(
                time: '19:30',
                title: 'Akşam yemeği',
                detail: 'Kuzguncuk',
                trailing: FbAvatarStack(people: family.take(4).toList()),
              ),
              FbTimeRow(
                time: '14:00',
                title: 'Heizungsservice anrufen',
                detail: '1 kapsül, tok karnına',
                state: FbTimeState.lit,
                trailing: FbAvatarStack(people: family),
                actions: [
                  FbButton(
                    'Aldım',
                    dense: true,
                    expand: false,
                    onPressed: () {},
                  ),
                  FbButton.quiet('10 dk ertele', dense: true, onPressed: () {}),
                ],
              ),
            ],
          ),
        ),
      );
    },
    looks: looks,
    statusBar: true,
  );

  shotWidget(
    'words',
    'page',
    (context) => FbPage(
      body: FbPictureAbove(
        'places',
        child: Padding(
          padding: FbSpace.page.copyWith(bottom: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const FbTitle('Telefonun uyurken de açık'),
              const SizedBox(height: 8),
              Text(
                'SOS ve siren saniyeler içinde gelsin diye Fambrella sunucumuza '
                'bağlı kalır. Bunun için pil kısıtlaması olmadan çalışması '
                'gerekir. Bağlıyken bir bildirim görürsün.',
                style: context.type.body.tinted(context.colors.inkSoft),
              ),
            ],
          ),
        ),
      ),
      bottom: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          FbButton('Pil kısıtlamasını kaldır', onPressed: () {}),
          FbButton.quiet('Şimdi değil', expand: true, onPressed: () {}),
        ],
      ),
    ),
    looks: looks,
    statusBar: true,
  );

  shotWidget(
    'words',
    'message',
    (context) => FbPage(
      title: 'Yerler',
      actions: [
        FbIconButton(FbIcons.plus, label: 'Yer ekle', onPressed: () {}),
      ],
      body: FbEmpty(
        picture: 'places',
        title: 'Evini haritaya ekle',
        body: 'Ailen eve vardığında haber veririz, sormana gerek kalmaz.',
        action: FbButton('Yer ekle', expand: false, onPressed: () {}),
      ),
    ),
    looks: looks,
    statusBar: true,
  );

  shotWidget(
    'words',
    'title',
    (context) => FbPage(
      title: 'Benachrichtigungseinstellungen',
      subtitle: 'Büyükanneannem Nermin seni nasıl görsün?',
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 24,
        children: [
          Padding(
            padding: FbSpace.page,
            child: FbTwoButtons(
              FbButton('112 anrufen', icon: FbIcons.phone, onPressed: () {}),
              FbButton.outline(
                'Ich bin in Sicherheit',
                icon: FbIcons.check,
                onPressed: () {},
              ),
            ),
          ),
          FbChipRow(
            chosen: 2,
            children: [
              for (final (i, label) in const [
                'Süresiz',
                '1 saat',
                'Akşama kadar',
                'Yarın sabaha kadar',
                'Saat seç',
              ].indexed)
                FbChip(label: label, selected: i == 2, onTap: () {}),
            ],
          ),
          Padding(
            padding: FbSpace.page,
            child: FbSegments<int>(
              options: const {0: 'Genau', 1: 'Ungefähr', 2: 'Ausgeschaltet'},
              value: 1,
              onChanged: (_) {},
            ),
          ),
          FbRoundActions(
            actions: [
              for (final (icon, label) in const [
                (FbIcons.handWaving, 'Alles gut?'),
                (FbIcons.chatCircle, 'Nachricht'),
                (FbIcons.phone, 'Anrufen'),
                (FbIcons.navigationArrow, 'Wegbeschreibung'),
              ])
                FbRoundAction(icon: icon, label: label, onPressed: () {}),
            ],
          ),
          FbRoundActions(
            actions: [
              for (final (icon, label) in const [
                (FbIcons.phone, 'Ara'),
                (FbIcons.siren, 'Siren'),
              ])
                FbRoundAction(icon: icon, label: label, onPressed: () {}),
            ],
          ),
        ],
      ),
      bottom: FbButton(
        'Akku-Einschränkung jetzt gleich aufheben',
        onPressed: () {},
      ),
    ),
    looks: looks,
    statusBar: true,
  );

  shotWidget(
    'words',
    'family',
    (context) => Scaffold(
      body: Column(
        spacing: 32,
        children: [
          FbCanopy(
            people: [
              for (final (i, person) in family.indexed)
                FbCanopyPerson(
                  id: '$i',
                  name: person.name,
                  colorIndex: person.colorIndex,
                  state: i == 6 ? FbPersonState.noSignal : FbPersonState.ok,
                ),
            ],
            selectedId: '2',
            onSelected: (_) {},
          ),
          FbShelter(
            people: [
              for (final (i, person) in family.take(11).indexed)
                FbShelterPerson(
                  id: '$i',
                  name: person.name,
                  colorIndex: person.colorIndex,
                  state: switch (i) {
                    9 => FbPersonState.coming,
                    1 => FbPersonState.seen,
                    _ => FbPersonState.waiting,
                  },
                ),
            ],
            child: FbHoldButton(
              label: 'SOS',
              size: 190,
              onHeld: () {},
              child: Text(
                'SOS',
                style: context.type.display.tinted(context.colors.onSos),
              ),
            ),
          ),
          const Spacer(),
          FbTabBar(
            current: 0,
            onSelected: (_) {},
            center: FbSosTab(isCurrent: false, onTap: () {}, onHeld: () {}),
            items: const [
              FbTabItem(
                icon: FbIcons.mapTrifold,
                activeIcon: FbIconsFill.mapTrifold,
                label: 'Familie',
              ),
              FbTabItem(
                icon: FbIcons.chatCircle,
                activeIcon: FbIconsFill.chatCircle,
                label: 'Nachrichten',
                badge: 2,
              ),
              FbTabItem(
                icon: FbIcons.sun,
                activeIcon: FbIconsFill.sun,
                label: 'Heute',
              ),
              FbTabItem(
                icon: FbIcons.list,
                activeIcon: FbIconsFill.list,
                label: 'Menü',
              ),
            ],
          ),
        ],
      ),
    ),
    looks: looks,
    statusBar: true,
  );
}

/// Something in front of a row, 44 wide.
class FbTimeCircle extends StatelessWidget {
  const FbTimeCircle({required this.count, super.key});

  final int count;

  @override
  Widget build(BuildContext context) => FbMoreFaces(count);
}
