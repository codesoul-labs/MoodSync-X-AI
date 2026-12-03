import 'package:flutter/material.dart';

import '../screens/achievements_screen.dart';
import '../screens/dashboard_screen.dart';
import '../screens/history_screen.dart';
import '../screens/journal_screen.dart';
import '../screens/mode_chooser_screen.dart';
import '../screens/mood_sync_screen.dart';
import '../screens/music_screen.dart';
import '../screens/playlists_screen.dart';
import '../screens/profile_screen.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({super.key, this.initialMode});

  final String? initialMode;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _index = 0;
  late String _mode;

  @override
  void initState() {
    super.initState();
    _mode = widget.initialMode == 'music' ? 'music' : 'mood';
    if (_mode == 'music') _index = 0;
  }

  List<Widget> get _pages => _mode == 'music'
      ? const [
          MusicScreen(),
          PlaylistsScreen(),
          ProfileScreen(),
        ]
      : const [
          MoodSyncScreen(),
          DashboardScreen(),
          MusicScreen(),
          ProfileScreen(),
        ];

  List<String> get _titles => _mode == 'music'
      ? const ['Music', 'Playlists', 'You']
      : const ['Mood Sync', 'Home', 'Music', 'You'];

  void _open(BuildContext context, Widget screen) {
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));
  }

  @override
  Widget build(BuildContext context) {
    final pages = _pages;
    final safeIndex = _index.clamp(0, pages.length - 1);

    return Scaffold(
      appBar: AppBar(
        title: Text(_titles[safeIndex]),
        leading: Builder(
          builder: (ctx) => IconButton(
            icon: const Icon(Icons.menu_rounded),
            onPressed: () => Scaffold.of(ctx).openEndDrawer(),
          ),
        ),
      ),
      endDrawer: Drawer(
        backgroundColor: AppTheme.surface,
        child: SafeArea(
          child: ListView(
            padding: const EdgeInsets.symmetric(vertical: 8),
            children: [
              const Padding(
                padding: EdgeInsets.all(16),
                child: Text('MoodSync X AI', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              ),
              ListTile(
                leading: const Icon(Icons.tune),
                title: const Text('Change experience'),
                onTap: () {
                  Navigator.pop(context);
                  Navigator.of(context).pushReplacement(
                    MaterialPageRoute<void>(builder: (_) => const ModeChooserScreen()),
                  );
                },
              ),
              if (_mode == 'mood') ...[
                ListTile(
                  leading: const Icon(Icons.history),
                  title: const Text('Mood history'),
                  onTap: () {
                    Navigator.pop(context);
                    _open(context, const HistoryScreen());
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.book_outlined),
                  title: const Text('Journal'),
                  onTap: () {
                    Navigator.pop(context);
                    _open(context, const JournalScreen());
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.emoji_events_outlined),
                  title: const Text('Achievements'),
                  onTap: () {
                    Navigator.pop(context);
                    _open(context, const AchievementsScreen());
                  },
                ),
              ],
              ListTile(
                leading: const Icon(Icons.queue_music),
                title: const Text('Playlists'),
                onTap: () {
                  Navigator.pop(context);
                  _open(context, const PlaylistsScreen());
                },
              ),
            ],
          ),
        ),
      ),
      body: Column(
        children: [
          Expanded(child: pages[safeIndex]),
          const MiniPlayer(),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: safeIndex,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: _mode == 'music'
            ? const [
                NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Home'),
                NavigationDestination(icon: Icon(Icons.queue_music), label: 'Lists'),
                NavigationDestination(icon: Icon(Icons.person_outline), label: 'You'),
              ]
            : const [
                NavigationDestination(icon: Icon(Icons.face_retouching_natural), label: 'Mood'),
                NavigationDestination(icon: Icon(Icons.dashboard_outlined), label: 'Home'),
                NavigationDestination(icon: Icon(Icons.library_music_outlined), label: 'Music'),
                NavigationDestination(icon: Icon(Icons.person_outline), label: 'You'),
              ],
      ),
    );
  }
}
