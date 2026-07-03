export default function Navbar() {
  return (
    <header className="w-full bg-inherit">
      <div className=" ">
        <div className="flex h-20 items-center justify-between">
          
          {/* LEFT: LOGO */}
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center text-2xl justify-center rounded-lg bg-yellow-400 font-extrabold text-slate-900 ">
              FN
            </div>

            <div className="flex flex-col ">
              <span className="text-white text-2xl font-semibold">
                FundNest
              </span>
              <span className="text-sm text-white/60">
                Powered by DoKrunch from aurus.ai
              </span>
            </div>
          </div>

          {/* RIGHT: NAV LINKS */}
          <nav className="flex items-center gap-10">
            <a
              href="/"
              className="text-white/80 text-sm font-medium hover:text-white transition"
            >
              About
            </a>
            <a
              href="/"
              className="text-white/80 text-sm font-medium hover:text-white transition"
            >
              Features
            </a>
            <a
              href="/"
              className="text-white/80 text-sm font-medium hover:text-white transition"
            >
              Contact
            </a>
          </nav>
        </div>
      </div>
    </header>
  );
}
