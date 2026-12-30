import 'package:fambrella/core/api/api_client.dart';
import 'package:fambrella/features/family/data/invites.dart';
import 'package:fambrella/modules/modules.dart';

/// What people change about their family and each other. All of it happens now or not at
/// all, and the words of the server are the ones to show when it says no.
class FamilyCalls {
  const FamilyCalls(this._ref);

  final Ref _ref;

  ApiClient get _api => _ref.read(apiProvider);
  String get _path => _ref.read(familyPathProvider);

  Future<void> rename(String name) async {
    await _api.sendNow('PATCH', _path, body: {'name': name});
    await _families();
  }

  /// [id] comes from the page, so that pressing again after a lost answer does not
  /// prepare a second place. For somebody of 13 to 17 the page has asked whether it is
  /// their parent or guardian who invites.
  Future<Invite> invite({
    required String id,
    required Role role,
    required String name,
  }) => _invite(role, {'id': id, if (name.isNotEmpty) 'name': name});

  /// When 48 hours were not enough. Everything that was entered for [member] stays.
  Future<Invite> inviteAgain(Member member, {required String id}) =>
      _invite(member.role, {'id': id, 'memberId': member.id});

  Future<Invite> _invite(Role role, Json body) async {
    final answer = await _api.sendNow(
      'POST',
      '$_path/invites',
      body: {
        ...body,
        'role': role.wire,
        if (role == Role.child) 'guardian': true,
      },
    );
    await _reload(invites: true);
    return Invite.fromJson(answer! as Json);
  }

  Future<void> withdraw(Invite invite) async {
    await _end('DELETE', '$_path/invites/${invite.id}');
    await _reload(invites: true);
  }

  /// `displayName`, `relation`, `colorIndex`, `role`.
  Future<void> change(Member member, Json changes) async {
    await _api.sendNow('PATCH', '$_path/members/${member.id}', body: changes);
    await _reload();
  }

  Future<void> remove(Member member) async {
    await _end('DELETE', '$_path/members/${member.id}');
    await _reload(invites: !member.isActive);
  }

  Future<void> leave() async {
    await _end('POST', '$_path/leave');
    await _families();
  }

  /// Not always the family on screen: before an account can go, every family of that
  /// person needs somebody else.
  Future<void> handOver(String familyId, Member to) async {
    await _api.sendNow(
      'POST',
      '/families/$familyId/owner',
      body: {'memberId': to.id},
    );
    await _families();
  }

  Future<void> delete(String familyId) async {
    await _end('DELETE', '/families/$familyId');
    await _families();
  }

  /// What is not there any more has ended: only the answer to the first try got lost.
  Future<void> _end(String method, String path) async {
    try {
      await _api.sendNow(method, path);
    } on ApiError catch (error) {
      if (!error.isGone) rethrow;
    }
  }

  Future<void> _reload({bool invites = false}) async {
    if (invites) _ref.invalidate(invitesProvider);
    await _ref.read(familyProvider.notifier).refresh();
  }

  /// The families of this person, and with them the family on screen. It has happened, so
  /// it is no failure when the list comes a little later.
  Future<void> _families() async {
    await quietly(_ref.read(sessionProvider.notifier).reload);
    _ref.invalidate(familyProvider);
  }
}

final familyCallsProvider = Provider<FamilyCalls>(FamilyCalls.new);

extension Heirs on FamilyState {
  /// Who can take over: grown-up, with an account, and here already. Admins first.
  List<Member> get heirs => [
    for (final role in const [Role.admin, Role.adult, Role.elder])
      for (final member in others)
        if (member.role == role && member.userId != null) member,
  ];
}

/// Any family of this person, also one that is not on screen.
final anyFamilyProvider = cachedReadBy<FamilyState, String>(
  request: (_, familyId) => ReadRequest('/families/$familyId'),
  decode: (json) => FamilyState.fromJson(json! as Json),
  refreshOn: const {'family.changed', 'member.changed'},
);
