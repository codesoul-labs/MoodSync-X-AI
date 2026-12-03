import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ModeProvider } from './context/ModeContext';
import AppLayout from './components/AppLayout';
import HomePage, { NotFoundRedirect } from './components/HomePage';

const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegistrationPage = lazy(() => import('./pages/RegistrationPage'));
const ModeChooserPage = lazy(() => import('./pages/ModeChooserPage'));
const MoodSyncPage = lazy(() => import('./pages/MoodSyncPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const JournalPage = lazy(() => import('./pages/JournalPage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const EmotionDNAPage = lazy(() => import('./pages/EmotionDNAPage'));
const PlaylistsPage = lazy(() => import('./pages/PlaylistsPage'));
const MusicLibraryPage = lazy(() => import('./pages/MusicLibraryPage'));
const MusicYourLibraryPage = lazy(() => import('./pages/MusicYourLibraryPage'));
const MusicSearchPage = lazy(() => import('./pages/MusicSearchPage'));
const QueuePage = lazy(() => import('./pages/QueuePage'));
const MusicCollectionPage = lazy(() => import('./pages/MusicCollectionPage'));
const MoodResetPage = lazy(() => import('./pages/MoodResetPage'));
const ArtistPage = lazy(() => import('./pages/ArtistPage'));
const ActorPage = lazy(() => import('./pages/ActorPage'));
const MoviePage = lazy(() => import('./pages/MoviePage'));
const GenrePage = lazy(() => import('./pages/GenrePage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const AdminLoginPage = lazy(() => import('./pages/AdminLoginPage'));
const AdminLayout = lazy(() => import('./components/AdminLayout'));
const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage'));
const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsersPage'));
const AdminUserDetailPage = lazy(() => import('./pages/admin/AdminUserDetailPage'));
const AdminActivityPage = lazy(() => import('./pages/admin/AdminActivityPage'));

function PageLoader() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center">
      <div className="glass px-6 py-4 text-sm text-white/70">Loading…</div>
    </div>
  );
}

function LazyPage({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageLoader />}>{children}</Suspense>;
}

export default function App() {
  return (
    <AuthProvider>
      <ModeProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route
              path="/login"
              element={
                <LazyPage>
                  <LoginPage />
                </LazyPage>
              }
            />
            <Route
              path="/register"
              element={
                <LazyPage>
                  <RegistrationPage />
                </LazyPage>
              }
            />
            <Route
              path="/choose-mode"
              element={
                <LazyPage>
                  <ModeChooserPage />
                </LazyPage>
              }
            />
            <Route
              path="/admin/login"
              element={
                <LazyPage>
                  <AdminLoginPage />
                </LazyPage>
              }
            />
            <Route
              path="/admin"
              element={
                <LazyPage>
                  <AdminLayout />
                </LazyPage>
              }
            >
              <Route
                index
                element={
                  <LazyPage>
                    <AdminDashboardPage />
                  </LazyPage>
                }
              />
              <Route
                path="users"
                element={
                  <LazyPage>
                    <AdminUsersPage />
                  </LazyPage>
                }
              />
              <Route
                path="users/:id"
                element={
                  <LazyPage>
                    <AdminUserDetailPage />
                  </LazyPage>
                }
              />
              <Route
                path="activity"
                element={
                  <LazyPage>
                    <AdminActivityPage />
                  </LazyPage>
                }
              />
            </Route>
            <Route element={<AppLayout />}>
              <Route
                path="/mood-sync"
                element={
                  <LazyPage>
                    <MoodSyncPage />
                  </LazyPage>
                }
              />
              <Route
                path="/dashboard"
                element={
                  <LazyPage>
                    <DashboardPage />
                  </LazyPage>
                }
              />
              <Route
                path="/check-in"
                element={
                  <LazyPage>
                    <MoodSyncPage />
                  </LazyPage>
                }
              />
              <Route
                path="/history"
                element={
                  <LazyPage>
                    <HistoryPage />
                  </LazyPage>
                }
              />
              <Route
                path="/journal"
                element={
                  <LazyPage>
                    <JournalPage />
                  </LazyPage>
                }
              />
              <Route
                path="/analytics"
                element={
                  <LazyPage>
                    <AnalyticsPage />
                  </LazyPage>
                }
              />
              <Route
                path="/emotion-dna"
                element={
                  <LazyPage>
                    <EmotionDNAPage />
                  </LazyPage>
                }
              />
              <Route
                path="/playlists"
                element={
                  <LazyPage>
                    <PlaylistsPage />
                  </LazyPage>
                }
              />
              <Route
                path="/music"
                element={
                  <LazyPage>
                    <MusicLibraryPage />
                  </LazyPage>
                }
              />
              <Route
                path="/music/search"
                element={
                  <LazyPage>
                    <MusicSearchPage />
                  </LazyPage>
                }
              />
              <Route
                path="/music/queue"
                element={
                  <LazyPage>
                    <QueuePage />
                  </LazyPage>
                }
              />
              <Route
                path="/music/library"
                element={
                  <LazyPage>
                    <MusicYourLibraryPage />
                  </LazyPage>
                }
              />
              <Route
                path="/music/collection/:slug"
                element={
                  <LazyPage>
                    <MusicCollectionPage />
                  </LazyPage>
                }
              />
              <Route
                path="/music/artist/:name"
                element={
                  <LazyPage>
                    <ArtistPage />
                  </LazyPage>
                }
              />
              <Route
                path="/music/actor/:name"
                element={
                  <LazyPage>
                    <ActorPage />
                  </LazyPage>
                }
              />
              <Route
                path="/music/movie/:name"
                element={
                  <LazyPage>
                    <MoviePage />
                  </LazyPage>
                }
              />
              <Route
                path="/music/genre/:slug"
                element={
                  <LazyPage>
                    <GenrePage />
                  </LazyPage>
                }
              />
              <Route
                path="/mood-reset"
                element={
                  <LazyPage>
                    <MoodResetPage />
                  </LazyPage>
                }
              />
              <Route path="/achievements" element={<Navigate to="/analytics" replace />} />
              <Route path="/reports" element={<Navigate to="/analytics" replace />} />
              <Route
                path="/profile"
                element={
                  <LazyPage>
                    <ProfilePage />
                  </LazyPage>
                }
              />
            </Route>
            <Route path="*" element={<NotFoundRedirect />} />
          </Routes>
        </BrowserRouter>
      </ModeProvider>
    </AuthProvider>
  );
}