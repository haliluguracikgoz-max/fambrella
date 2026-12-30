import 'dart:async';

import 'package:fambrella/features/settings/data/app_version.dart';
import 'package:fambrella/features/settings/data/settings_pages.dart';
import 'package:fambrella/features/settings/data/support.dart';
import 'package:fambrella/features/settings/ui/page_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Which version this is, and whose work is inside.
class AboutPage extends ConsumerWidget {
  const AboutPage({super.key});

  static final _mapCopyright = Uri.https('www.openstreetmap.org', '/copyright');

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final c = context.colors;
    final version = ref.watch(appVersionProvider);
    return FbPage(
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PageHead(
            title: const TextSpan(text: 'Fambrella'),
            subtitle: version == null
                ? null
                : l10n.settingsVersion(
                    version: context.format.isolate(version),
                  ),
            end: ExcludeSemantics(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: c.canopy,
                ),
                child: SizedBox.square(
                  dimension: PageHead.endSize,
                  child: Icon(FbIconsFill.umbrella, size: 32, color: c.sun),
                ),
              ),
            ),
          ),
          FbGroup(
            children: [
              FbRow(
                icon: FbIcons.mapTrifold,
                title: l10n.settingsMapData,
                subtitle: l10n.settingsMapDataBy,
                onTap: () =>
                    unawaited(ref.read(openOutsideProvider)(_mapCopyright)),
              ),
              FbRow(
                icon: FbIcons.code,
                title: l10n.settingsLicences,
                onTap: () => context.push(SettingsPages.licences),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
