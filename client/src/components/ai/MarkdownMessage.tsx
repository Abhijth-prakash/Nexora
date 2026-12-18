import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import 'highlight.js/styles/github.css';

type MarkdownMessageProps = { content: string };

const MarkdownMessage = ({ content }: MarkdownMessageProps) => (
  <div className="min-w-0 max-w-full [overflow-wrap:anywhere] text-sm leading-6 text-gray-700">
    <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} skipHtml
      components={{
        h1: ({ children }) => <h1 className="mb-2 mt-3 text-base font-bold text-gray-900">{children}</h1>,
        h2: ({ children }) => <h2 className="mb-2 mt-3 text-base font-semibold text-gray-900">{children}</h2>,
        h3: ({ children }) => <h3 className="mb-1 mt-2 text-sm font-semibold text-gray-900">{children}</h3>,
        p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
        strong: ({ children }) => <strong className="font-semibold text-gray-900">{children}</strong>,
        ul: ({ children }) => <ul className="mb-3 list-disc space-y-1 pl-5">{children}</ul>,
        ol: ({ children, start }) => <ol start={start} className="mb-3 list-decimal space-y-1 pl-5">{children}</ol>,
        pre: ({ children }) => <pre className="my-3 max-w-full overflow-x-auto overscroll-x-contain rounded-lg border border-gray-200 bg-white p-3 text-xs">{children}</pre>,
        code: ({ className, children }) => <code className={className || 'rounded bg-white px-1 py-0.5 text-[#b83b2c]'}>{children}</code>,
        blockquote: ({ children }) => <blockquote className="my-3 border-l-2 border-[#ff624d] pl-3 text-gray-600">{children}</blockquote>,
        a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-[#c23c2b] underline underline-offset-2">{children}</a>,
        img: () => null,
        table: ({ children }) => <div className="my-3 max-w-full overflow-x-auto overscroll-x-contain"><table className="w-full border-collapse text-xs">{children}</table></div>,
        th: ({ children }) => <th className="border border-gray-200 bg-[#fff0ed] px-3 py-2 text-left font-semibold text-gray-900">{children}</th>,
        td: ({ children }) => <td className="border border-gray-200 bg-white px-3 py-2">{children}</td>,
        hr: () => <hr className="my-3 border-gray-200" />,
      }}>
      {content}
    </ReactMarkdown>
  </div>
);
export default MarkdownMessage;
