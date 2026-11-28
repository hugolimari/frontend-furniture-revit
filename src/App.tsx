export default function App() {
  return (
    <div className="flex h-screen w-screen flex-col bg-[#0E1013] text-[#E5E7EB]">
      <header className="flex h-[44px] items-center justify-between border-b border-[#2A2F38] bg-[#141619] px-4">
        <div className="flex items-center gap-3">
          <span className="font-mono-cad text-xs font-semibold tracking-wider text-[#E5E7EB]">
            MUEBLEGEN // REVIT 2027
          </span>
          <span className="border border-[#2A2F38] px-1.5 py-0.5 font-mono-cad text-[11px] text-[#9CA3AF]">
            HITO A1
          </span>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="border border-[#2A2F38] bg-[#141619] px-6 py-4 text-center">
          <p className="font-mono-cad text-xs text-[#9CA3AF]">
            Workbench listo para núcleo geométrico y visor 3D (Pasos A2–A4).
          </p>
        </div>
      </main>
    </div>
  );
}
