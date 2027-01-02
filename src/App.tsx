import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { supabase } from './lib/supabase'
import { viewAsBase } from './lib/viewAs'
import { Loading } from './components/ui'
import Login from './pages/Login'
import CoachLayout from './coach/CoachLayout'
import CoachHome from './coach/CoachHome'
import Clients from './coach/Clients'
import ClientPage from './coach/ClientPage'
import CheckinsPage from './coach/CheckinsPage'
import Inbox from './coach/Inbox'
import CalendarPage from './coach/CalendarPage'
import Tasks from './coach/Tasks'
import Forms from './coach/Forms'
import Workouts from './coach/Workouts'
import ExerciseLibrary from './coach/ExerciseLibrary'
import Nutrition from './coach/Nutrition'
import GroupPage from './coach/Groups'
import ResourcesPage from './coach/ResourcesPage'
import CoachSettings from './coach/CoachSettings'
import ConnectClaude from './coach/ConnectClaude'
import ClientLayout from './client/ClientLayout'
import CyclePage from './client/CyclePage'
import Home from './client/Home'
import NotificationsPage from './client/NotificationsPage'
import CheckinPage from './client/CheckinPage'
import WeighinPage from './client/WeighinPage'
import ProtocolsPage from './client/ProtocolsPage'
import CallPage from './client/CallPage'
import ChatPage from './client/ChatPage'
import Me from './client/Me'
import ProgressPage from './client/ProgressPage'
import Train, { DoWorkout } from './client/Train'
import Food from './client/Food'
import PlanWeek from './client/PlanWeek'
import IntakePage from './client/Intake'
import Onboarding from './coach/Onboarding'
import SetPassword from './pages/SetPassword'
import ProtocolPrint from './pages/ProtocolPrint'

function Gate() {
  const { session, profile, loading } = useAuth()
  if (loading) return <div className="center-page"><Loading /></div>
  if (viewAsBase && !profile) return <div className="center-page"><p className="muted" style={{ textAlign: 'center' }}>We couldn't open this app. Close it and try again.</p></div>
  if (!session) return <Login />
  if (session.user.user_metadata?.needs_password) return <SetPassword />
  if (!profile) return <div className="center-page"><div className="card stack" style={{ maxWidth: 420 }}><h2>We couldn't find your account</h2><button className="btn" onClick={() => supabase.auth.signOut()}>Log out</button></div></div>
  if (profile.role === 'client' && (!profile.coach_id || profile.status === 'archived')) {
    return <div className="center-page"><div className="card stack" style={{ maxWidth: 420 }}><h2>Your account isn't active</h2><p style={{ margin: 0 }}>Message Sammie and she'll sort it out.</p><button className="btn ghost" onClick={() => supabase.auth.signOut()}>Log out</button></div></div>
  }
  if (profile.role === 'coach') return (
    <Routes>
      <Route path="connect-claude" element={<ConnectClaude />} />
      <Route path="protocol/:id" element={<ProtocolPrint />} />
      <Route element={<CoachLayout />}>
        <Route index element={<CoachHome />} />
        <Route path="clients" element={<Clients />} />
        <Route path="clients/:id/:tab?" element={<ClientPage />} />
        <Route path="checkins" element={<CheckinsPage />} />
        <Route path="messages/:id?" element={<Inbox />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="forms" element={<Forms />} />
        <Route path="workouts" element={<Workouts />} />
        <Route path="workouts/library" element={<ExerciseLibrary />} />
        <Route path="nutrition" element={<Nutrition />} />
        <Route path="resources" element={<ResourcesPage />} />
        <Route path="groups/:id" element={<GroupPage />} />
        <Route path="settings" element={<CoachSettings />} />
        <Route path="onboarding" element={<Onboarding />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  )
  return (
    <Routes>
      <Route path="protocol/:id" element={<ProtocolPrint />} />
      <Route element={<ClientLayout />}>
        <Route index element={<Home />} />
        <Route path="train" element={<Train />} />
        <Route path="train/:workoutId" element={<DoWorkout />} />
        <Route path="food" element={<Food />} />
        <Route path="food/plan" element={<PlanWeek />} />
        <Route path="checkin" element={<CheckinPage />} />
        <Route path="weigh-in" element={<WeighinPage />} />
        <Route path="protocols" element={<ProtocolsPage />} />
        <Route path="chat" element={<ChatPage />} />
        <Route path="call/:invite" element={<CallPage />} />
        <Route path="me" element={<Me />} />
        <Route path="progress" element={<ProgressPage />} />
        <Route path="intake/:id" element={<IntakePage />} />
        <Route path="cycle" element={<CyclePage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return <AuthProvider><BrowserRouter basename={viewAsBase}><Gate /></BrowserRouter></AuthProvider>
}
