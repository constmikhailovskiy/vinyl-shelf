import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Landing } from "./components/Landing";
import { ShelfPage } from "./components/Shelf";
import { RecordPage } from "./components/RecordPage";
import "./theme.css";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/shelf" element={<ShelfPage />} />
        <Route path="/r/:id" element={<RecordPage />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    </BrowserRouter>
  );
}
