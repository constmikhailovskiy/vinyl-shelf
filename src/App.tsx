import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Landing } from "./components/Landing";
import { ShelfPage } from "./components/Shelf";
import { RecordPage } from "./components/RecordPage";
import { SharedRecordPage } from "./components/SharedRecordPage";
import { SharedShelfPage } from "./components/SharedShelfPage";
import { LikedPage } from "./components/LikedPage";
import { PrivacyPage } from "./components/PrivacyPage";
import { WishlistPage } from "./components/WishlistPage";
import { DevicesPage } from "./components/DevicesPage";
import { SyncProvider } from "./lib/sync/useSync";
import "./theme.css";

/** The route table, without a router: the app wraps it in BrowserRouter, tests in MemoryRouter. */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/shelf" element={<ShelfPage />} />
      <Route path="/r/:id" element={<RecordPage />} />
      <Route path="/wishlist" element={<WishlistPage />} />
      <Route path="/liked" element={<LikedPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/devices" element={<DevicesPage />} />
      <Route path="/link" element={<DevicesPage />} />
      <Route path="/s/:id" element={<SharedShelfPage />} />
      <Route path="/s/:id/r/:recordId" element={<SharedRecordPage />} />
      <Route path="*" element={<Landing />} />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <SyncProvider>
        <AppRoutes />
      </SyncProvider>
    </BrowserRouter>
  );
}
