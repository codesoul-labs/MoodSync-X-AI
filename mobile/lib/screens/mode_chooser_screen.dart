import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'home_shell.dart';

const _modeKey = 'moodsync_app_mode';
const _rememberKey = 'moodsync_remember_mode';

class ModeChooserScreen extends StatefulWidget {
  const ModeChooserScreen({super.key});

  static Future<String?> loadSavedMode() async {
    final prefs = await SharedPreferences.getInstance();
    if (prefs.getBool(_rememberKey) == false) return null;
    return prefs.getString(_modeKey);
  }

  @override
  State<ModeChooserScreen> createState() => _ModeChooserScreenState();
}

class _ModeChooserScreenState extends State<ModeChooserScreen> {
  String? _picking;

  Future<void> _choose(String mode) async {
    setState(() => _picking = mode);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_rememberKey, true);
    await prefs.setString(_modeKey, mode);
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(
        builder: (_) => HomeShell(initialMode: mode),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF0B0B12),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
          child: Column(
            children: [
              const Spacer(flex: 2),
              Text(
                'MOODSYNC X AI',
                style: TextStyle(
                  letterSpacing: 3,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: Colors.white.withValues(alpha: 0.45),
                ),
              ),
              const SizedBox(height: 14),
              Text(
                "Who's listening?",
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: Colors.white,
                    ),
              ),
              const SizedBox(height: 8),
              Text(
                'Pick how you want to use MoodSync',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white.withValues(alpha: 0.5)),
              ),
              const SizedBox(height: 48),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: [
                  _ProfileTile(
                    title: 'Mood Base',
                    subtitle: 'Music for how\nyou feel',
                    icon: Icons.face_retouching_natural,
                    colors: const [Color(0xFF8B5CF6), Color(0xFFD946EF), Color(0xFF6D28D9)],
                    loading: _picking == 'mood',
                    onTap: _picking == null ? () => _choose('mood') : null,
                  ),
                  _ProfileTile(
                    title: 'Only Music',
                    subtitle: 'Full music\nlibrary',
                    icon: Icons.headphones,
                    colors: const [Color(0xFF38BDF8), Color(0xFF3B82F6), Color(0xFF312E81)],
                    loading: _picking == 'music',
                    onTap: _picking == null ? () => _choose('music') : null,
                  ),
                ],
              ),
              const Spacer(flex: 3),
              Text(
                'You can switch profiles anytime from the menu',
                style: TextStyle(fontSize: 12, color: Colors.white.withValues(alpha: 0.3)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ProfileTile extends StatelessWidget {
  const _ProfileTile({
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.colors,
    required this.loading,
    required this.onTap,
  });

  final String title;
  final String subtitle;
  final IconData icon;
  final List<Color> colors;
  final bool loading;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Column(
        children: [
          AnimatedScale(
            scale: loading ? 1.05 : 1,
            duration: const Duration(milliseconds: 200),
            child: Container(
              width: 120,
              height: 120,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(24),
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: colors,
                ),
                boxShadow: [
                  BoxShadow(
                    color: colors.first.withValues(alpha: 0.35),
                    blurRadius: 24,
                    offset: const Offset(0, 10),
                  ),
                ],
              ),
              child: loading
                  ? const Center(child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                  : Icon(icon, size: 52, color: Colors.white),
            ),
          ),
          const SizedBox(height: 14),
          Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: Colors.white)),
          const SizedBox(height: 4),
          Text(
            subtitle,
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 12, height: 1.3, color: Colors.white.withValues(alpha: 0.45)),
          ),
        ],
      ),
    );
  }
}
