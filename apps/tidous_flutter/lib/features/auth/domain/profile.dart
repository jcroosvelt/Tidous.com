class Profile {
  const Profile({required this.username, required this.displayName, required this.email, this.bio = '', this.visibility = 'public'});

  factory Profile.fromJson(Map<String, dynamic> json) => Profile(
    username: json['username'] as String,
    displayName: json['displayName'] as String,
    email: json['email'] as String,
    bio: json['bio'] as String? ?? '',
    visibility: json['visibility'] as String? ?? 'public',
  );

  final String username;
  final String displayName;
  final String email;
  final String bio;

  /// « public » ou « private »
  final String visibility;
}

/// Même règle que le serveur, qui reste seul juge.
bool isAdult(DateTime birth, DateTime today) => !DateTime.utc(birth.year + 18, birth.month, birth.day).isAfter(DateTime.utc(today.year, today.month, today.day));
