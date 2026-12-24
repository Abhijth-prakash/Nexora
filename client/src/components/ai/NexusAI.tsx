import { useLocation, useSearchParams } from "react-router-dom";
import { Bot, Sparkles } from "lucide-react";
import { useAppSelector } from "../../redux/hooks";
import Ai from "../../pages/ai/ai";

const NexusAI = () => {
  const sessionVersion = useAppSelector(state => state.userData.sessionVersion);
  const { state } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const setChatOpen = (open: boolean) => {
    const params = new URLSearchParams(searchParams);
    if (open) params.set("chat", "open");
    else params.delete("chat");
    setSearchParams(params, { replace: true, preventScrollReset: true, state });
  };

  if (searchParams.get("chat") === "open") {
    return <Ai key={sessionVersion} onClose={() => setChatOpen(false)} />;
  }

  return (
    // On phones the launcher stops above the footer instead of covering its links.
    <div className="sticky bottom-0 z-30 h-0 md:contents">
      <button
        type="button"
        onClick={() => setChatOpen(true)}
        aria-label="Open Nexus AI shopping assistant"
        aria-haspopup="dialog"
        className="group absolute md:fixed bottom-6 right-6 z-30 flex size-14 cursor-pointer items-center justify-center rounded-full bg-gradient-to-br from-[#ff624d] to-[#ff927e] text-white shadow-lg transition duration-200 hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ff624d] motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none max-sm:bottom-[calc(1rem+env(safe-area-inset-bottom))] max-sm:right-4 max-sm:size-12"
      >
        <Bot size={26} strokeWidth={1.8} aria-hidden />
        <span className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full border-2 border-white bg-black">
          <Sparkles size={10} aria-hidden />
        </span>
        <span role="tooltip" className="pointer-events-none absolute right-full mr-3 hidden whitespace-nowrap rounded-lg bg-gray-950 px-3 py-2 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none md:block">
          Ask Nexus AI
        </span>
      </button>
    </div>
  );
};

export default NexusAI;
