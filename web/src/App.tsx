import AppShell from './app/AppShell';
import { MushroomProvider } from './state/MushroomStore';

// App.tsx giờ chỉ là composition root: Provider + Shell.
// Mọi state + logic nằm trong state/MushroomStore.tsx,
// mọi giao diện nằm trong features/, mọi gọi backend nằm trong api/.
// Không còn 1 file 1092 dòng chứa tất cả.
export default function App() {
  return (
    <MushroomProvider>
      <AppShell />
    </MushroomProvider>
  );
}
