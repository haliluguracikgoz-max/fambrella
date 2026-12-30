import 'package:fambrella/features/lists/data/family_list.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Asks for the name of a list, and for a new one also what it is for. Null when the
/// person closes it.
Future<({ListKind kind, String title})?> askForName(
  BuildContext context, {
  FamilyList? list,
}) => showFbSheet(context, builder: (_) => _NameSheet(list));

class _NameSheet extends StatefulWidget {
  const _NameSheet(this.list);

  final FamilyList? list;

  @override
  State<_NameSheet> createState() => _NameSheetState();
}

class _NameSheetState extends State<_NameSheet> {
  late final _name = TextEditingController(text: widget.list?.title);
  late ListKind _kind = widget.list?.kind ?? ListKind.shopping;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  void _save() {
    final title = _name.text.trim();
    if (title.isEmpty) return;
    Navigator.pop(context, (kind: _kind, title: title));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final isNew = widget.list == null;
    return FbSheet(
      title: isNew ? l10n.listsNew : l10n.listsRename,
      actions: [
        ListenableBuilder(
          listenable: _name,
          builder: (context, _) => FbButton(
            isNew ? l10n.listsCreate : l10n.coreSave,
            onPressed: _name.text.trim().isEmpty ? null : _save,
          ),
        ),
      ],
      children: [
        Padding(
          padding: FbSpace.page,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: FbSpace.x4,
            children: [
              if (isNew)
                FbSegments(
                  options: {
                    ListKind.shopping: l10n.listsKindShopping,
                    ListKind.tasks: l10n.listsKindTasks,
                  },
                  value: _kind,
                  onChanged: (kind) => setState(() => _kind = kind),
                ),
              FbTextField(
                controller: _name,
                hint: switch (_kind) {
                  ListKind.shopping => l10n.listsNameShopping,
                  ListKind.tasks => l10n.listsNameTasks,
                },
                spokenLabel: l10n.listsName,
                autofocus: true,
                maxLength: 80,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _save(),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
