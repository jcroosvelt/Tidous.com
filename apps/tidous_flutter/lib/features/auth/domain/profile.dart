class Profile {
  const Profile({this.id = '', required this.username, required this.displayName, required this.email, this.bio = '', this.visibility = 'public', this.roles = const [], this.hasPassword = true});

  factory Profile.fromJson(Map<String, dynamic> json) => Profile(
    id: json['id'] as String? ?? '',
    username: json['username'] as String,
    displayName: json['displayName'] as String,
    email: json['email'] as String,
    bio: json['bio'] as String? ?? '',
    visibility: json['visibility'] as String? ?? 'public',
    roles: (json['roles'] as List? ?? []).cast<String>(),
    hasPassword: json['hasPassword'] as bool? ?? true,
  );

  final String id;
  final String username;
  final String displayName;
  final String email;
  final String bio;

  final List<String> roles;
  bool get isModerator => roles.contains('moderator') || roles.contains('admin');

  bool get isAdmin => roles.contains('admin');

  /// Faux pour un compte créé avec Google, tant qu'il n'a pas choisi de mot de passe.
  final bool hasPassword;

  /// « public » ou « private »
  final String visibility;
}

/// Même règle que le serveur, qui reste seul juge.
bool isAdult(DateTime birth, DateTime today) => !DateTime.utc(birth.year + 18, birth.month, birth.day).isAfter(DateTime.utc(today.year, today.month, today.day));
