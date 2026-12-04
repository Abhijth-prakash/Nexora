
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import 'highlight.js/styles/github-dark.css';

type MarkdownMessageProps = {
    content: string;
};

const MarkdownMessage = ({ content }: MarkdownMessageProps) => {
    return (
        <div className="text-sm text-gray-300 leading-7 break-words">
            <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[rehypeHighlight]}
                skipHtml
                components={{
                    h1: ({ children }) => (
                        <h1 className="text-2xl font-bold text-white mt-6 mb-4">
                            {children}
                        </h1>
                    ),

                    h2: ({ children }) => (
                        <h2 className="text-xl font-semibold text-white mt-5 mb-3">
                            {children}
                        </h2>
                    ),

                    h3: ({ children }) => (
                        <h3 className="text-lg font-semibold text-white mt-4 mb-2">
                            {children}
                        </h3>
                    ),

                    p: ({ children }) => (
                        <p className="mb-3 leading-7">
                            {children}
                        </p>
                    ),

                    strong: ({ children }) => (
                        <strong className="font-semibold text-white">
                            {children}
                        </strong>
                    ),

                    ul: ({ children }) => (
                        <ul className="list-disc pl-6 mb-4 space-y-1">
                            {children}
                        </ul>
                    ),

                    ol: ({ children, start }) => (
                        <ol
                            start={start}
                            className="list-decimal pl-6 mb-4 space-y-1"
                        >
                            {children}
                        </ol>
                    ),

                    li: ({ children }) => (
                        <li className="pl-1">
                            {children}
                        </li>
                    ),

                    pre: ({ children }) => (
                        <pre className="bg-[#0d1117] border border-white/10 rounded-xl my-4 p-4 overflow-x-auto text-sm">
                            {children}
                        </pre>
                    ),

                    code: ({ className, children }) => (
                        <code
                            className={className || 'rounded px-1.5 py-0.5 bg-white/10 text-violet-300 text-sm'}
                        >
                            {children}
                        </code>
                    ),

                    blockquote: ({ children }) => (
                        <blockquote className="border-l-4 border-violet-500 pl-4 my-4 text-gray-400 italic">
                            {children}
                        </blockquote>
                    ),

                    a: ({ href, children }) => (
                        <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-violet-400 hover:text-violet-300 underline"
                        >
                            {children}
                        </a>
                    ),

                    table: ({ children }) => (
                        <div className="overflow-x-auto my-4">
                            <table className="w-full border-collapse text-sm">
                                {children}
                            </table>
                        </div>
                    ),

                    th: ({ children }) => (
                        <th className="border border-white/10 bg-white/5 px-4 py-3 text-left font-semibold text-white">
                            {children}
                        </th>
                    ),

                    td: ({ children }) => (
                        <td className="border border-white/10 px-4 py-3">
                            {children}
                        </td>
                    ),

                    hr: () => (
                        <hr className="border-white/10 my-6" />
                    )
                }}
            >
                {content}
            </ReactMarkdown>
        </div>
    );
};

export default MarkdownMessage;
