import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';

/// A place in the umbrella that waits for somebody, and who is invited to it.
typedef KeptPlace = ({Member? invited, FbUmbrellaPlace place});

/// The two places beside me as long as nobody else has joined: the ring with the letter
/// and the name of whoever is invited, or an empty one.
(KeptPlace, KeptPlace) keptBesideMe(FamilyState family) {
  final invited = [
    for (final member in family.members)
      if (!member.isActive) member,
  ];
  KeptPlace keptFor(Member? member, String id) => (
    invited: member,
    place: member == null
        ? FbUmbrellaPlace.free(id: id)
        : FbUmbrellaPlace(
            id: member.id,
            name: member.firstName,
            face: (size) =>
                FbKeptPlace(name: member.name, size: size, onCanopy: true),
          ),
  );
  return (
    keptFor(invited.firstOrNull, 'first'),
    keptFor(invited.elementAtOrNull(1), 'second'),
  );
}
