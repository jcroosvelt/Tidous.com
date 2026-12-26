class Profile {
  const Profile({required this.username, required this.displayName, required this.email});

  factory Profile.fromJson(Map<String, dynamic> json) => Profile(username: json['username'] as String, displayName: json['displayName'] as String, email: json['email'] as String);

  final String username;
  final String displayName;
  final String email;
}

/// Même règle que le serveur, qui reste seul juge.
bool isAdult(DateTime birth, DateTime today) => !DateTime.utc(birth.year + 18, birth.month, birth.day).isAfter(DateTime.utc(today.year, today.month, today.day));
