import { useSearchParams } from "react-router-dom";
import { Bot, Sparkles, ArrowUpRight } from "lucide-react";
import { useAppSelector } from "../../redux/hooks";
import Ai from "../../pages/ai/ai";

const NexusAI = () => {
  const sessionVersion = useAppSelector(state => state.userData.sessionVersion);
  const [searchParams, setSearchParams] = useSearchParams();

  const isChatOpen = searchParams.get("chat") === "open";

  const setChatOpen = (open: boolean) => {
    const params = new URLSearchParams(window.location.search);

    if (open) {
      params.set("chat", "open");
    } else {
      params.delete("chat");
    }

    setSearchParams(params, {
      replace: true,
      preventScrollReset: true,
    });
  };

  return (
    <>
      {/* Floating chatbot button */}
      {!isChatOpen && (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          aria-label="Open Nexus AI shopping assistant"
          aria-haspopup="dialog"
          aria-expanded={isChatOpen}
          title="Ask Nexus AI"
          className="group fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-full border border-gray-100 bg-white p-2 text-left shadow-[0_8px_35px_rgba(0,0,0,0.12)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_12px_40px_rgba(255,98,77,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff624d] focus-visible:ring-offset-2 sm:bottom-6 sm:right-6 sm:pr-5 motion-reduce:transform-none motion-reduce:transition-none"
        >
          {/* Bot icon */}
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ff624d] to-[#ff927e] text-white shadow-sm">
            <Bot size={25} strokeWidth={1.8} />

            <div className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-black">
              <Sparkles size={10} className="text-white" />
            </div>
          </div>

          {/* Button text */}
          <div className="hidden sm:block">
            <div className="flex items-center gap-2">
              <p className="text-sm font-bold text-gray-900">
                Ask Nexus AI
              </p>

              <span className="rounded-full bg-[#fff0ed] px-1.5 py-0.5 text-[9px] font-bold text-[#ff624d]">
                AI
              </span>
            </div>

            <p className="mt-0.5 text-[10px] font-medium text-gray-400">
              Your shopping assistant
            </p>
          </div>

          <ArrowUpRight
            size={17}
            className="hidden text-[#ff624d] transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 sm:block"
          />
        </button>
      )}

      {/* Chatbot modal */}
      {isChatOpen && (
        <Ai key={sessionVersion} onClose={() => setChatOpen(false)} />
      )}
    </>
  );
};

export default NexusAI;