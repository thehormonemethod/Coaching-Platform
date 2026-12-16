import { useAuth } from '../lib/auth'
import Chat from '../components/Chat'

export default function ChatPage() {
  const { profile } = useAuth()
  return (
    <>
      <h1 style={{ fontSize: 30 }}>Sammie</h1>
      <Chat clientId={profile!.id} meId={profile!.id} placeholder="Message Sammie" />
    </>
  )
}
