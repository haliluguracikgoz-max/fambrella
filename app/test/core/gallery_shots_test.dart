import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';

import '../support/shots.dart';

/// Every shared component. Look at `build/shots/gallery/_sheet.png` for light and dark
/// and at `build/shots/gallery_more/_sheet.png` for right to left and large text.
void main() {
  shotGroup('gallery', columns: 6);
  shotGroup('gallery_more', columns: 6);

  const people = [
    FbCanopyPerson(id: '1', name: 'Ayşe', colorIndex: 0),
    FbCanopyPerson(id: '2', name: 'Mehmet', colorIndex: 1),
    FbCanopyPerson(
      id: '3',
      name: 'Zeynep',
      colorIndex: 2,
      state: FbPersonState.late,
    ),
    FbCanopyPerson(
      id: '4',
      name: 'Can',
      colorIndex: 3,
      state: FbPersonState.lowBattery,
    ),
    FbCanopyPerson(
      id: '5',
      name: 'Nermin',
      colorIndex: 4,
      state: FbPersonState.noSignal,
    ),
    FbCanopyPerson(
      id: '6',
      name: 'Kemal',
      colorIndex: 5,
      state: FbPersonState.sos,
    ),
  ];

  board('buttons', [
    FbButton('Devam et', onPressed: () {}),
    FbButton('Kaydediliyor', busy: true, onPressed: () {}),
    const FbButton('Devam et', onPressed: null),
    FbButton.outline('Davet et', icon: FbIcons.userPlus, onPressed: () {}),
    FbButton.quiet('Şimdi değil', onPressed: () {}),
    FbButton.destructive('Aileden ayrıl', onPressed: () {}),
    FbButton.emergency('Yardım iste', onPressed: () {}),
    FbAnswers(
      no: 'Şimdi değil',
      onNo: () {},
      yes: 'Kabul ediyorum',
      onYes: () {},
    ),
    Row(
      children: [
        FbButton('Aldım', dense: true, expand: false, onPressed: () {}),
        const SizedBox(width: 8),
        FbButton.outline(
          'Ertele',
          dense: true,
          expand: false,
          onPressed: () {},
        ),
        const Spacer(),
        FbIconButton(FbIcons.gearSix, label: 'Ayarlar', onPressed: () {}),
        FbIconButton.floating(
          FbIcons.crosshairSimple,
          label: 'Ortala',
          onPressed: () {},
        ),
      ],
    ),
    Center(
      child: FbHoldButton(
        label: 'SOS',
        size: 112,
        onHeld: () {},
        child: Builder(
          builder: (context) => Text(
            'SOS',
            style: context.type.title.tinted(context.colors.onSos),
          ),
        ),
      ),
    ),
  ]);

  board('round actions', [
    for (final count in [5, 4, 3, 2])
      FbRoundActions(
        actions: [
          for (final (icon, label) in const [
            (FbIcons.handWaving, 'Nasılsın?'),
            (FbIcons.chatCircle, 'Mesaj'),
            (FbIcons.phone, 'Ara'),
            (FbIcons.navigationArrow, 'Yol tarifi'),
            (FbIcons.siren, 'Siren'),
          ].take(count))
            FbRoundAction(icon: icon, label: label, onPressed: () {}),
        ],
      ),
  ], margin: 0);

  board('rows', [
    FbGroup.people(
      title: 'Aile',
      children: [
        for (final (name, line, battery, state) in const [
          ('Ayşe', 'Ev, 2 saattir', 82, FbPersonState.ok),
          ('Mehmet', 'Son görülme: 5 dk önce', 12, FbPersonState.lowBattery),
          ('Kemal', 'Ulaşılamıyor', 23, FbPersonState.noSignal),
        ])
          FbRow(
            leading: FbAvatar(
              name: name,
              colorIndex: battery % 8,
              state: state,
            ),
            title: name,
            subtitle: line,
            trailing: FbBattery(battery),
            onTap: () {},
          ),
      ],
    ),
    FbGroup(
      title: 'Güvenlik',
      footer: 'Ailen yalnızca acil durumda haber alır.',
      children: [
        FbRow(icon: FbIcons.pill, title: 'İlaçlar', value: '3', onTap: () {}),
        FbSwitchRow(
          icon: FbIcons.pulse,
          title: 'Hareketsizlik uyarısı',
          subtitle: '4 saat hareket yoksa sorar',
          value: true,
          onChanged: (_) {},
        ),
        FbSwitchRow(
          icon: FbIcons.mapPin,
          title: 'Konum paylaşımı',
          value: false,
          onChanged: (_) {},
        ),
        FbRow(title: 'Son 7 günde hepsi alındı', arrow: true, onTap: () {}),
      ],
    ),
    const FbPoints([
      (FbIcons.mapPin, 'Konumların ve geçmişin silinir'),
      (FbIcons.umbrella, 'Ailen SOS’unu artık alamaz, sen de onlarınkini'),
    ]),
  ], margin: 0);

  for (final (group, looks) in const [
    ('gallery', [Look.tr, Look.trDark]),
    ('gallery_more', [Look.ar, Look.trHuge]),
  ]) {
    shotWidget(
      group,
      'sheet',
      (context) => _onSheet(
        context,
        FbSheet(
          title: 'Nermin seni nasıl görsün?',
          message: 'İstediğin zaman değiştirirsin.',
          actions: [FbButton('Yaklaşık paylaş', onPressed: () {})],
          children: [
            for (final (i, (title, meaning)) in const [
              ('Tam konum', 'Nerede olduğunu görür'),
              ('Yaklaşık', 'Aşağı yukarı nerede olduğunu görür'),
              ('Kapalı', 'İkiniz de birbirinizi görmezsiniz'),
            ].indexed)
              FbChoiceRow(
                title: title,
                subtitle: meaning,
                selected: i == 1,
                onTap: () {},
              ),
          ],
        ),
      ),
      looks: looks,
    );
    shotWidget(
      group,
      'question',
      (context) => _onSheet(
        context,
        FbSheet(
          title: 'Kemal sana yazamasın mı?',
          message: 'Özelden ikiniz de yazamazsınız. SOS, siren ve konum kalır.',
          actions: [
            FbButton('Engelle', onPressed: () {}),
            FbButton.quiet('Vazgeç', expand: true, onPressed: () {}),
          ],
          children: const [],
        ),
      ),
      looks: looks,
    );
  }

  board('fields', [
    const FbTextField(label: 'E-posta', hint: 'ornek@example.com'),
    FbTextField(
      label: 'Adın',
      controller: TextEditingController(text: 'Ayşe'),
      helper: 'Ailen seni bu adla görür.',
    ),
    FbTextField(
      label: 'E-posta',
      controller: TextEditingController(text: 'ayse@example'),
      error: 'Bu adres eksik görünüyor. Bir kez daha bak.',
    ),
    FbSearchField(onChanged: (_) {}),
    FbCodeField(
      controller: TextEditingController(text: '4829'),
      onCompleted: (_) {},
    ),
    const FbSegments(
      options: {0: 'Gün', 1: 'Hafta', 2: 'Ay'},
      value: 1,
      onChanged: _nothing,
    ),
    FbChips(
      children: [
        FbChip(label: 'Yoldayım', onTap: () {}),
        FbChip(label: 'Geldim', selected: true, onTap: () {}),
        FbChip(label: '5 dakikaya oradayım', onTap: () {}),
      ],
    ),
    Row(
      spacing: 16,
      children: [
        FbSwitch(value: true, onChanged: (_) {}),
        FbSwitch(value: false, onChanged: (_) {}),
        FbCheck(value: true, onChanged: (_) {}, label: 'Süt'),
        FbCheck(value: false, onChanged: (_) {}, label: 'Ekmek'),
      ],
    ),
  ]);

  board('messages', [
    const FbBanner(
      tone: FbTone.sos,
      icon: FbIconsFill.siren,
      title: 'Kemal yardım istiyor',
      message: 'Üsküdar, 2 dakika önce',
    ),
    FbBanner(
      tone: FbTone.warn,
      icon: FbIcons.batteryLow,
      title: 'Can: pil az',
      message: 'Yüzde 12 kaldı.',
      onClose: () {},
      closeLabel: 'Kapat',
    ),
    FbBanner(
      tone: FbTone.info,
      icon: FbIcons.path,
      title: 'Mehmet yolda',
      message: 'Tahmini varış 10:25',
      actionLabel: 'Haritada göster',
      onAction: () {},
    ),
    const FbBanner(
      tone: FbTone.safe,
      icon: FbIcons.checkCircle,
      title: 'Zeynep güvende',
    ),
    FbOfflineNote(since: shotTime.subtract(const Duration(minutes: 12))),
    FbCard(
      child: Builder(
        builder: (context) => Text(
          'Bir kart, yalnızca içerik bir bütünse.',
          style: context.type.body,
        ),
      ),
    ),
    const FbEmpty(
      picture: 'calendar',
      title: 'Bugün için bir şey yok',
      body: 'İlaçlar, randevular ve görevler burada görünür.',
    ),
  ]);

  board('avatars', [
    Wrap(
      spacing: 12,
      runSpacing: 12,
      children: [
        for (var i = 0; i < 8; i++)
          FbAvatar(name: 'AMZCNKEB'[i], colorIndex: i, size: 48),
        for (final (i, letter) in 'عمزجنكإب'.split('').indexed)
          FbAvatar(name: letter, colorIndex: i, size: 48),
      ],
    ),
    Wrap(
      spacing: 12,
      runSpacing: 12,
      children: [
        for (final state in FbPersonState.values)
          FbAvatar(name: 'Kemal', colorIndex: 3, size: 48, state: state),
      ],
    ),
    const Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        FbAvatarStack(people: _three),
        FbAvatarStack(people: [..._three, ..._three]),
      ],
    ),
    const Center(child: FbRing(value: 0.68, size: 160, child: Text('12:40'))),
    const FbSkeletonRows(count: 3),
  ]);

  board('times', [
    Column(
      children: [
        FbTimeRow(
          time: '06:00',
          title: 'Antibiyotik',
          state: FbTimeState.past,
          trailing: Builder(
            builder: (context) =>
                Icon(FbIcons.check, size: 20, color: context.colors.inkSoft),
          ),
        ),
        FbTimeRow(
          time: '08:00',
          title: 'Tansiyon ilacı',
          detail: '1 tablet',
          state: FbTimeState.missed,
          actions: [
            FbButton.outline(
              'Aldım',
              dense: true,
              expand: false,
              onPressed: () {},
            ),
          ],
        ),
        FbTimeRow(
          time: '14:00',
          title: 'Antibiyotik',
          detail: '1 kapsül, tok karnına',
          state: FbTimeState.lit,
          actions: [
            FbButton('Aldım', dense: true, expand: false, onPressed: () {}),
            FbButton.quiet('10 dk ertele', dense: true, onPressed: () {}),
          ],
        ),
        const FbTimeRow(
          time: '15:30',
          title: 'Diş hekimi',
          detail: 'Bahariye',
          trailing: FbAvatarStack(
            people: [(name: 'Can', colorIndex: 3, photoUrl: null)],
          ),
        ),
        const FbTimeRow(
          time: '19:30',
          title: 'Akşam yemeği',
          detail: 'Kuzguncuk',
          trailing: FbAvatarStack(people: _three),
        ),
        const SizedBox(height: 12),
        FbTimeRow.task(title: 'Kombi servisini ara', onTick: (_) {}),
        FbTimeRow.task(
          title: 'Mandalina ve kestane al',
          isDone: true,
          onTick: (_) {},
        ),
        const SizedBox(height: 24),
        FbTimeRow.running(
          icon: FbIcons.path,
          title: 'Mehmet eve geliyor',
          detail: 'Tahmini varış 10:25',
          actions: [
            FbButton(
              'Haritada göster',
              dense: true,
              expand: false,
              onPressed: () {},
            ),
          ],
        ),
      ],
    ),
  ], margin: 0);

  for (final (name, current) in const [('tabs', 0), ('tabs sos', null)]) {
    shotWidget(
      'gallery',
      name,
      (context) => Scaffold(
        backgroundColor: context.colors.ground,
        bottomNavigationBar: FbTabBar(
          current: current,
          onSelected: (_) {},
          center: FbSosTab(
            isCurrent: current == null,
            onTap: () {},
            onHeld: () {},
          ),
          items: const [
            FbTabItem(
              icon: FbIcons.umbrella,
              activeIcon: FbIconsFill.umbrella,
              label: 'Aile',
            ),
            FbTabItem(
              icon: FbIcons.chatCircle,
              activeIcon: FbIconsFill.chatCircle,
              label: 'Mesajlar',
              badge: 2,
            ),
            FbTabItem(
              icon: FbIcons.sun,
              activeIcon: FbIconsFill.sun,
              label: 'Bugün',
            ),
            FbTabItem(
              icon: FbIcons.list,
              activeIcon: FbIconsFill.list,
              label: 'Menü',
            ),
          ],
        ),
      ),
      looks: [
        Look.tr.copyWith(size: const Size(360, 120)),
        Look.trDark.copyWith(size: const Size(360, 120)),
      ],
    );
  }

  shotWidget(
    'gallery',
    'canopy',
    (context) => Scaffold(
      backgroundColor: context.colors.ground,
      body: Column(
        spacing: 24,
        children: [
          FbCanopy(
            people: people,
            selectedId: '2',
            onSelected: (_) {},
            onInvite: () {},
          ),
          FbCanopy(
            people: people.take(3).toList(),
            selectedId: null,
            onSelected: (_) {},
            onInvite: () {},
          ),
          // A pale face on yellow.
          FbCanopy(
            people: people.sublist(3),
            selectedId: '5',
            onSelected: (_) {},
          ),
        ],
      ),
    ),
    looks: const [Look.tr, Look.trDark],
  );

  for (final (group, looks) in const [
    ('gallery', [Look.tr, Look.trDark]),
    ('gallery_more', [Look.ar, Look.trHuge]),
  ]) {
    shotWidget(group, 'toast', (_) => const _ToastPage(), looks: looks);
  }

  shotWidget(
    'gallery',
    'pickers',
    (context) => Scaffold(
      backgroundColor: context.colors.ground,
      body: ListView(
        padding: const EdgeInsets.symmetric(vertical: 24),
        children: [
          FbMonth(
            month: shotTime,
            selected: DateTime(2026, 12, 18),
            onMonth: (_) {},
            onSelected: (_) {},
            marks: (day) => [
              if (day.day.isEven) context.colors.rain,
              if (day.day % 5 == 0) context.colors.warn,
            ],
          ),
          const SizedBox(height: 24),
          FbWheels(
            wheels: [
              FbWheel(
                label: 'Saat',
                count: 24,
                initial: 9,
                text: (value) => value.toString().padLeft(2, '0'),
                onChanged: (_) {},
              ),
              FbWheel(
                label: 'Dakika',
                count: 12,
                initial: 6,
                text: (value) => (value * 5).toString().padLeft(2, '0'),
                onChanged: (_) {},
              ),
            ],
          ),
        ],
      ),
    ),
    looks: const [Look.tr, Look.trDark],
  );
}

void _nothing(int value) {}

class _ToastPage extends StatefulWidget {
  const _ToastPage();

  @override
  State<_ToastPage> createState() => _ToastPageState();
}

class _ToastPageState extends State<_ToastPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _show());
  }

  void _show() => showFbToast(
    context,
    'Ailen görecek',
    actionLabel: 'Bir cümle ekle',
    onAction: () {},
  );

  @override
  Widget build(BuildContext context) => const FbPage(
    title: 'Bugün',
    body: FbRow(title: 'Kombi servisini ara'),
  );
}

Widget _onSheet(BuildContext context, Widget sheet) => Scaffold(
  backgroundColor: const Color(0xFF9296A0),
  body: Align(alignment: Alignment.bottomCenter, child: sheet),
);

const _three = [
  (name: 'Nermin', colorIndex: 4, photoUrl: null),
  (name: 'Kemal', colorIndex: 5, photoUrl: null),
  (name: 'Mehmet', colorIndex: 1, photoUrl: null),
];

void board(String name, List<Widget> children, {double margin = 20}) {
  for (final (group, looks) in const [
    ('gallery', [Look.tr, Look.trDark]),
    ('gallery_more', [Look.ar, Look.trHuge]),
  ]) {
    shotWidget(
      group,
      name,
      (context) => Scaffold(
        backgroundColor: context.colors.ground,
        body: ListView.separated(
          padding: EdgeInsets.symmetric(horizontal: margin, vertical: 20),
          itemCount: children.length,
          separatorBuilder: (_, _) => const SizedBox(height: 16),
          itemBuilder: (_, i) => children[i],
        ),
      ),
      looks: looks,
    );
  }
}
