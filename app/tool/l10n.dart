// Merges l10n/<feature>_<lang>.arb, checks them and generates lib/generated_l10n.
//
//   dart run tool/l10n.dart            merge, check, generate
//   dart run tool/l10n.dart --release  also fail when any language misses a text
//   dart run tool/l10n.dart --missing  list every missing key
import 'dart:convert';
import 'dart:io';

import 'src/arb.dart';

const _languages = ['en', 'tr', 'fr', 'de', 'es', 'pt', 'ar'];
const _source = 'l10n';
const _merged = 'build/l10n';
const _output = 'lib/generated_l10n';

Future<void> main(List<String> args) async {
  final release = args.contains('--release');
  final listMissing = args.contains('--missing');

  final files = <ArbFile>[];
  final problems = <String>[];
  for (final file in Directory(_source).listSync().whereType<File>()) {
    if (!file.path.endsWith('.arb')) continue;
    try {
      files.add(
        ArbFile.parse(file.uri.pathSegments.last, file.readAsStringSync()),
      );
    } on FormatException catch (e) {
      problems.add('${file.path}: ${e.message}');
    }
  }

  final result = mergeArbs(files, _languages);
  problems.addAll(result.problems);

  for (final warning in result.warnings) {
    stdout.writeln('note   $warning');
  }
  for (final language in _languages.skip(1)) {
    final missing = result.missing[language]!;
    if (missing.isEmpty) continue;
    final perFeature = <String, int>{};
    for (final key in missing) {
      final feature = result.featureOf[key]!;
      perFeature[feature] = (perFeature[feature] ?? 0) + 1;
    }
    final parts = perFeature.entries
        .map((e) => '${e.key} ${e.value}')
        .join(', ');
    stdout.writeln(
      '$language     ${missing.length} missing, shown in English ($parts)',
    );
    if (listMissing) missing.forEach(stdout.writeln);
    if (release || language == 'tr') {
      problems.add(
        '$language: ${missing.length} texts missing: ${missing.take(8).join(', ')}',
      );
    }
  }

  if (problems.isNotEmpty) {
    for (final problem in problems) {
      stderr.writeln('error  $problem');
    }
    stderr.writeln('${problems.length} problem(s). Nothing was generated.');
    exit(1);
  }

  final contents = {
    for (final language in _languages)
      'app_$language.arb': const JsonEncoder.withIndent(
        ' ',
      ).convert(result.merged[language]),
  };
  final stamp = '${contents.values.join('\n').hashCode}/${contents.length}';
  final stampFile = File('$_merged/.stamp');
  final fresh =
      File('$_output/l10n.dart').existsSync() &&
      stampFile.existsSync() &&
      stampFile.readAsStringSync() == stamp;
  if (fresh) {
    stdout.writeln('ok     ${result.keyCount} texts, nothing changed');
    return;
  }

  Directory(_merged).createSync(recursive: true);
  contents.forEach(
    (name, text) => File('$_merged/$name').writeAsStringSync(text),
  );
  final run = await Process.run(_flutter(), [
    'gen-l10n',
    '--arb-dir=$_merged',
    '--template-arb-file=app_en.arb',
    '--output-dir=$_output',
    '--output-localization-file=l10n.dart',
    '--output-class=L10n',
    '--no-nullable-getter',
    '--use-named-parameters',
  ], runInShell: true);
  if (run.exitCode != 0) {
    stderr
      ..writeln(run.stdout)
      ..writeln(run.stderr);
    exit(run.exitCode);
  }
  stampFile.writeAsStringSync(stamp);
  stdout.writeln(
    'ok     ${result.keyCount} texts in ${_languages.length} languages',
  );
}

/// The flutter that belongs to the running dart, so that PATH does not matter.
String _flutter() {
  final name = Platform.isWindows ? 'flutter.bat' : 'flutter';
  var folder = File(Platform.resolvedExecutable).parent;
  for (var i = 0; i < 5; i++) {
    final candidate = File('${folder.path}${Platform.pathSeparator}$name');
    if (candidate.existsSync()) return candidate.path;
    folder = folder.parent;
  }
  return name;
}
