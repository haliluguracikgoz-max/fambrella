import 'package:fambrella/features/settings/data/licences.dart';
import 'package:fambrella/features/settings/data/settings_pages.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

/// Whose work is inside the app, one row for each.
class LicencesPage extends ConsumerWidget {
  const LicencesPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final packages = ref.watch(licencesProvider).valueOrNull?.keys.toList();
    return FbPage(
      title: context.l10n.settingsLicences,
      slivers: [
        if (packages == null)
          const SliverToBoxAdapter(child: FbSkeletonRows(avatar: false))
        else
          SliverList.separated(
            itemCount: packages.length,
            separatorBuilder: (_, _) =>
                const FbHairline(indent: FbSpace.margin),
            itemBuilder: (context, i) => FbRow(
              title: packages[i],
              onTap: () => context.push(SettingsPages.licence(packages[i])),
            ),
          ),
      ],
    );
  }
}

/// The licences of one package, as they were written.
class LicencePage extends ConsumerWidget {
  const LicencePage(this.package, {super.key});

  final String package;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final entries = ref.watch(licencesProvider).valueOrNull?[package];
    return FbPage(
      title: package,
      slivers: [
        for (final entry in entries ?? const <LicenseEntry>[])
          SliverPadding(
            padding: FbSpace.page.copyWith(bottom: FbSpace.group),
            // They are all written in English.
            sliver: SliverList.list(
              children: [
                for (final paragraph in entry.paragraphs) _Paragraph(paragraph),
              ],
            ),
          ),
      ],
    );
  }
}

class _Paragraph extends StatelessWidget {
  const _Paragraph(this.paragraph);

  final LicenseParagraph paragraph;

  @override
  Widget build(BuildContext context) {
    final isCentred = paragraph.indent == LicenseParagraph.centeredIndent;
    return Padding(
      // check:ignore licences are English
      padding: EdgeInsets.only(
        left: isCentred ? 0 : 16.0 * paragraph.indent,
        bottom: FbSpace.item,
      ),
      child: Text(
        paragraph.text,
        style: context.type.caption,
        // check:ignore licences are English
        textAlign: isCentred ? TextAlign.center : TextAlign.left,
        textDirection: TextDirection.ltr,
      ),
    );
  }
}
