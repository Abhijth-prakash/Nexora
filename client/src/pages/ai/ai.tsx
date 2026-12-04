
import React, { useEffect, useState, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Send,
  Plus,
  MessageSquare,
  Search,
  Settings,
  Sparkles,
  Bot,
  User,
  Paperclip,
  Mic,
  PanelLeftClose,
  MoreHorizontal,
  ArrowDown,
  Pencil,
  Trash2,
} from 'lucide-react';

import socket from "../../utils/socket";
import MarkdownMessage from "../../components/ai/MarkdownMessage";
import AIProductCard from "../../components/ai/AIProductCard";

import { ConversationApi } from "../../utils/api";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import { UserProfile } from "../../redux/features/userSlice";
import type { BaseConversation, AIProductCardData } from "../../utils/baseTypes";
import type { SendMessagePayload, ReceiveMessagePayload } from "../../utils/apiTypes";

type Message = {
  role: 'user' | 'ai';
  content: string;
  products?: AIProductCardData[];
  historical?: boolean;
};

type Suggestion = {
  icon: string;
  title: string;
  description: string;
};

const Ai: React.FC = () => {
  const dispatch = useAppDispatch();
  const [, setSearchParams] = useSearchParams();
  const setSearchParamsRef = useRef(setSearchParams);
  setSearchParamsRef.current = setSearchParams;
  const { user, logged, loading: profileLoading } = useAppSelector((state) => state.userData);
  const [authReady, setAuthReady] = useState(false);
  const authLoading = !authReady || profileLoading;
  const userId = logged && user?._id ? String(user._id) : null;

  // Restore the cookie-backed session before connecting the socket.
  useEffect(() => {
    let cancelled = false;
    void dispatch(UserProfile()).finally(() => {
      if (!cancelled) setAuthReady(true);
    });
    return () => { cancelled = true; };
  }, [dispatch]);
  const [conversations, setConversations] = useState<BaseConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const busyRef = useRef(false);
  const sessionRef = useRef(0);
  const [chatError, setChatError] = useState('');
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState<string>('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [isConnected, setIsConnected] = useState<boolean>(
    socket.connected
  );

  const [isTyping, setIsTyping] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const pendingRef = useRef(false);
  const [isClearing, setIsClearing] = useState(false);
  const clearingRef = useRef(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const suggestions: Suggestion[] = [
    {
      icon: '🛍️',
      title: 'What categories are available?',
      description: 'Discover the Nexora catalogue',
    },
    {
      icon: '🎧',
      title: 'Show me headphones',
      description: 'Browse electronics and audio products',
    },
    {
      icon: '👕',
      title: 'Show me shirts under ₹2,000',
      description: 'Find products within your budget',
    },
    {
      icon: '⭐',
      title: 'Suggest products from your store',
      description: 'Explore available products and compare options',
    },
  ];

  const blocked = isPending || isClearing || isLoading || authLoading;

  const selectActive = (id: string | null, updateUrl = true) => {
    activeRef.current = id;
    setActiveConversationId(id);
    if (!updateUrl) return;
    const params = new URLSearchParams(window.location.search);
    if (id) params.set('conversation', id);
    else params.delete('conversation');
    if (params.toString() !== new URLSearchParams(window.location.search).toString()) {
      setSearchParamsRef.current(params, { replace: true });
    }
  };

  // Open an existing conversation
  const openConversation = async (id: string) => {
    if (!userId || authLoading || busyRef.current || pendingRef.current || clearingRef.current) return;
    const session = sessionRef.current;
    busyRef.current = true;
    setIsLoading(true);
    setChatError('');
    try {
      const response = await ConversationApi.getMessages(id);
      if (session !== sessionRef.current) return;
      selectActive(id);
      setMessages(response.data.map((item): Message => ({
        role: item.role === 'assistant' ? 'ai' : 'user',
        content: item.content,
        products: item.role === 'assistant' && Array.isArray(item.products) ? item.products : [],
        historical: true,
      })));
      setMessage('');
    } catch {
      if (session === sessionRef.current) setChatError('Unable to load conversation.');
    } finally {
      if (session === sessionRef.current) {
        busyRef.current = false;
        setIsLoading(false);
      }
    }
  };

  const handleRename = async (id: string, oldTitle: string) => {
    if (!userId || authLoading || busyRef.current || pendingRef.current || clearingRef.current) return;
    const title = window.prompt('Rename conversation', oldTitle)?.trim();
    if (!title || title === oldTitle) return;
    const session = sessionRef.current;
    busyRef.current = true;
    setIsLoading(true);
    setChatError('');
    try {
      const response = await ConversationApi.renameConversation(id, { title: title.slice(0, 100) });
      if (session !== sessionRef.current) return;
      setConversations(prev => [response.data, ...prev.filter(item => item._id !== id)]);
    } catch {
      if (session === sessionRef.current) setChatError('Unable to rename conversation.');
    } finally {
      if (session === sessionRef.current) {
        busyRef.current = false;
        setIsLoading(false);
      }
    }
  };

  const handleDelete = async (id: string) => {
    if (!userId || authLoading || busyRef.current || pendingRef.current || clearingRef.current) return;
    if (!window.confirm('Delete this conversation permanently?')) return;
    const session = sessionRef.current;
    busyRef.current = true;
    setIsLoading(true);
    setChatError('');
    try {
      await ConversationApi.deleteConversation(id);
      if (session !== sessionRef.current) return;
      setConversations(prev => prev.filter(item => item._id !== id));
      if (activeRef.current === id) {
        selectActive(null);
        setMessages([]);
        setMessage('');
      }
    } catch {
      if (session === sessionRef.current) setChatError('Unable to delete conversation.');
    } finally {
      if (session === sessionRef.current) {
        busyRef.current = false;
        setIsLoading(false);
      }
    }
  };

  const handleSend = (): void => {
    const trimmedMessage = message.trim();
    if (!trimmedMessage || !socket.connected || authLoading || pendingRef.current || clearingRef.current || busyRef.current) return;
    if (trimmedMessage.length > 2000) {
      setChatError('Your message exceeds the maximum character limit.');
      return;
    }
    setChatError('');
    pendingRef.current = true;
    setIsPending(true);
    setMessages(prev => [...prev, { role: 'user', content: trimmedMessage }]);
    const payload: SendMessagePayload = {
      message: trimmedMessage,
      conversationId: activeRef.current,
    };
    socket.emit('send-message', payload);
    setMessage('');
  };

  // Reset account-specific state and reconnect when authentication changes.
  useEffect(() => {
    if (!authReady) return;
    const session = ++sessionRef.current;
    const isCurrent = () => sessionRef.current === session;
    const savedId = new URLSearchParams(window.location.search).get("conversation");
    selectActive(null, false);
    if (!userId) selectActive(null);
    setConversations([]);
    setMessages([]);
    setMessage('');
    setChatError('');
    setSearch('');
    setIsConnected(false);
    pendingRef.current = false;
    clearingRef.current = false;
    busyRef.current = false;
    setIsPending(false);
    setIsTyping(false);
    setIsClearing(false);
    setIsLoading(false);

    const resetProcessing = () => {
      pendingRef.current = false;
      setIsPending(false);
      setIsTyping(false);
    };

    const handleConnect = () => setIsConnected(true);
    const handleDisconnect = () => {
      setIsConnected(false);
      if (pendingRef.current) setChatError('Connection lost. Reopen saved chats to check message status.');
      resetProcessing();
      clearingRef.current = false;
      setIsClearing(false);
      if (!userId) {
        setMessages([]);
        selectActive(null);
      }
    };
    const handleAiTyping = (typing: boolean) => {
      setIsTyping(typing);
      if (!typing) resetProcessing();
    };
    const handleConversationCreated = (conversation: BaseConversation) => {
      if (!isCurrent() || !pendingRef.current || !conversation?._id) return;
      if (!userId || String(conversation.userId) !== userId) {
        setChatError('Session mismatch. Please refresh or sign in again.');
        return;
      }

      const id = String(conversation._id);
      if (activeRef.current !== null && activeRef.current !== id) return;
      selectActive(id);
      const normalized = { ...conversation, _id: id };
      setConversations(prev => [normalized, ...prev.filter(item => item._id !== id)]);
    };

    const handleReceiveMessage = (reply: ReceiveMessagePayload) => {
      if (!isCurrent() || !pendingRef.current) return;
      if (!reply || typeof reply.content !== 'string' ||
          (reply.conversationId !== null && typeof reply.conversationId !== 'string')) {
        setChatError('Invalid AI response.');
        return;
      }

      const responseId = reply.conversationId === null ? null : String(reply.conversationId);
      const currentId = activeRef.current;

      // The server can create a conversation for the first message.
      // Adopt its ID even if conversation-created was missed.
      if (userId && currentId === null && responseId !== null) {
        selectActive(responseId);
        void ConversationApi.getConversation(responseId)
          .then(response => {
            if (!isCurrent()) return;
            const conversation = response.data;
            setConversations(prev => prev.some(item => item._id === responseId)
              ? prev
              : [conversation, ...prev]);
          })
          .catch(() => {
            if (isCurrent()) setChatError('Unable to refresh the saved conversation list.');
          });
      } else if (responseId !== currentId || (userId !== null && responseId === null)) {
        setChatError('Unexpected conversation response. Please reopen your chat.');
        return;
      }

      setChatError('');
      setMessages(prev => [...prev, {
        role: 'ai',
        content: reply.content,
        products: Array.isArray(reply.products) ? reply.products : [],
      }]);
      if (responseId) {
        setConversations(prev => {
          const item = prev.find(c => c._id === responseId);
          return item ? [{ ...item, updatedAt: new Date().toISOString() }, ...prev.filter(c => c._id !== item._id)] : prev;
        });
      }
      // Keep send locked until the server's final ai-typing:false event.
    };
    const handleChatError = (error: string) => {
      setChatError(typeof error === 'string' ? error : 'Unable to process your message.');
      // Validation errors occur before ai-typing starts and have no final event.
      // Socket events arrive in order; the server is already finished for these errors.
      resetProcessing();
    };
    const handleConversationCleared = () => {
      clearingRef.current = false;
      setIsClearing(false);
      selectActive(null);
      setMessages([]);
      setMessage('');
      setChatError('');
      resetProcessing();
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleDisconnect);
    socket.on('receive-message', handleReceiveMessage);
    socket.on('conversation-created', handleConversationCreated);
    socket.on('chat-error', handleChatError);
    socket.on('ai-typing', handleAiTyping);
    socket.on('conversation-cleared', handleConversationCleared);
    socket.connect();
    setIsConnected(socket.connected);

    if (userId) {
      busyRef.current = true;
      setIsLoading(true);
      const restoreConversation = async () => {
        try {
          const response = await ConversationApi.getConversations();
          if (!isCurrent()) return;
          setConversations(response.data);

          // Only restore a conversation owned by the current account.
          if (!savedId) return;
          if (!response.data.some(item => String(item._id) === savedId)) {
            selectActive(null);
            setChatError('Saved conversation is no longer available.');
            return;
          }

          const history = await ConversationApi.getMessages(savedId);
          if (!isCurrent()) return;
          selectActive(savedId);
          setMessages(history.data.map((item): Message => ({
            role: item.role === 'assistant' ? 'ai' : 'user',
            content: item.content,
            products: item.role === 'assistant' && Array.isArray(item.products) ? item.products : [],
            historical: true,
          })));
        } catch {
          if (isCurrent()) setChatError('Unable to restore saved conversations. Please try again.');
        } finally {
          if (isCurrent()) {
            busyRef.current = false;
            setIsLoading(false);
          }
        }
      };
      void restoreConversation();
    }

    return () => {
      sessionRef.current++;
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleDisconnect);
      socket.off('receive-message', handleReceiveMessage);
      socket.off('conversation-created', handleConversationCreated);
      socket.off('chat-error', handleChatError);
      socket.off('ai-typing', handleAiTyping);
      socket.off('conversation-cleared', handleConversationCleared);
      socket.disconnect();
    };
  }, [authReady, userId]);

  // Scroll to the latest message
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({
      behavior: 'smooth',
    });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  return (
    <div className="flex h-screen bg-[#09090b] text-white overflow-hidden">

      {/* Sidebar */}
      <aside className="w-[260px] bg-[#111113] border-r border-white/5 flex flex-col p-4 shrink-0">

        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-gradient-to-br from-violet-500 to-indigo-600 rounded-xl flex items-center justify-center">
              <Sparkles size={19} />
            </div>

            <span className="text-lg font-semibold tracking-tight">
              Nexus AI
            </span>
          </div>

          <button className="text-gray-500 hover:text-white">
            <PanelLeftClose size={19} />
          </button>
        </div>

        {/* New Chat */}
        <button
          disabled={blocked || !isConnected}
          onClick={() => {
            if (authLoading || busyRef.current || pendingRef.current || clearingRef.current || !socket.connected) return;
            clearingRef.current = true;
            setIsClearing(true);
            socket.emit('clear-conversation');
          }}
          className="flex items-center justify-center gap-2 w-full bg-white text-black rounded-xl py-3 text-sm font-semibold hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed transition"
        >
          <Plus size={18} />
          New chat
        </button>

        {/* Workspace */}
        <div className="flex flex-col gap-1 mt-7">
          <p className="text-xs text-gray-500 font-medium mb-3 px-2 uppercase tracking-wider">
            Workspace
          </p>

          <button className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-gray-300 hover:bg-white/5">
            <Search size={17} />
            Search chats
          </button>

          <button className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-gray-300 hover:bg-white/5">
            <MessageSquare size={17} />
            All conversations
          </button>
        </div>

        {/* Recent Conversations */}
        <div className="mt-8 min-h-0 flex-1 overflow-y-auto">
          <p className="text-xs text-gray-500 font-medium mb-3 px-2 uppercase tracking-wider">
            Recent
          </p>

          {userId ? (
            <>
              <input value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search conversations" aria-label="Search conversations"
                className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-xs mb-3 outline-none" />
              {conversations.filter(item => item.title.toLowerCase().includes(search.toLowerCase())).map(item => (
                <div key={item._id} className={`flex items-center rounded-lg ${activeConversationId === item._id ? 'bg-violet-500/15' : 'hover:bg-white/5'}`}>
                  <button disabled={blocked} onClick={() => void openConversation(item._id)}
                    className="flex-1 min-w-0 text-left truncate px-3 py-2.5 text-sm text-gray-300 disabled:opacity-50"
                    title={item.title}>{item.title}</button>
                  <button disabled={blocked} onClick={() => void handleRename(item._id, item.title)}
                    aria-label={`Rename ${item.title}`} className="p-2 text-gray-500 hover:text-white disabled:opacity-30"><Pencil size={13} /></button>
                  <button disabled={blocked} onClick={() => void handleDelete(item._id)}
                    aria-label={`Delete ${item.title}`} className="p-2 text-gray-500 hover:text-red-400 disabled:opacity-30"><Trash2 size={13} /></button>
                </div>
              ))}
              {!conversations.length && <p className="px-2 text-xs text-gray-500">{isLoading ? 'Loading chats...' : 'No saved conversations yet.'}</p>}
            </>
          ) : <p className="px-2 text-xs text-gray-500">Sign in to save your conversations.</p>}

        </div>

        {/* User Profile */}
        <div className="mt-auto border-t border-white/5 pt-4">
          <button className="flex items-center gap-3 px-3 py-3 w-full hover:bg-white/5 rounded-lg">

            <div className="w-9 h-9 bg-gradient-to-br from-orange-400 to-pink-500 rounded-full flex items-center justify-center text-sm font-bold">
              {userId ? user?.name?.charAt(0).toUpperCase() : "G"}
            </div>

            <div className="text-left flex-1">
              <p className="text-sm font-medium">
                {userId ? user?.name : "Guest"}
              </p>

              <p className="text-xs text-gray-500">
                {userId ? "Free plan" : "Temporary chat"}
              </p>
            </div>

            <Settings
              size={17}
              className="text-gray-500"
            />
          </button>
        </div>
      </aside>

      {/* Main Chat */}
      <main className="flex-1 flex flex-col min-w-0">

        {/* Header */}
        <header className="h-[65px] border-b border-white/5 flex items-center justify-between px-6 shrink-0">

          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-gray-200">
              {conversations.find(item => item._id === activeConversationId)?.title || "New conversation"}
            </span>

            <span className="text-gray-600">/</span>

            <span className="text-sm text-gray-500">
              AI Assistant
            </span>
          </div>

          <div className="flex items-center gap-4">

            {/* Dynamic Connection Status */}
            <span
              className={`flex items-center gap-2 text-xs ${
                isConnected
                  ? 'text-emerald-400'
                  : 'text-red-400'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isConnected
                    ? 'bg-emerald-400'
                    : 'bg-red-400'
                }`}
              />

              {authLoading ? 'Checking session...' : isConnected ? 'Online' : 'Offline'}
            </span>

            <button className="text-gray-500 hover:text-white">
              <MoreHorizontal size={20} />
            </button>
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-5 py-8">

          {chatError && <p role="alert" className="max-w-3xl mx-auto mb-4 text-sm text-red-400">{chatError}</p>}
          {messages.length === 0 ? (
            <div className="max-w-3xl mx-auto h-full flex flex-col justify-center">

              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-500/20 to-indigo-500/20 border border-violet-500/20 flex items-center justify-center mb-7">
                <Sparkles
                  size={28}
                  className="text-violet-400"
                />
              </div>

              <h1 className="text-4xl md:text-5xl font-semibold tracking-tight mb-4">
                What can I help

                <span className="block text-transparent bg-clip-text bg-gradient-to-r from-violet-400 to-indigo-400">
                  you with today?
                </span>
              </h1>

              <p className="text-gray-500 text-base mb-10 max-w-lg leading-relaxed">
                Your intelligent shopping companion. Discover products,
                compare options and find something that fits your budget.
              </p>

              {/* Suggestions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                {suggestions.map(
                  (item: Suggestion, index: number) => (
                    <button
                      key={index}
                      onClick={() => setMessage(item.title)}
                      className="text-left border border-white/10 bg-white/[0.02] hover:bg-white/[0.06] hover:border-violet-500/30 rounded-xl p-4 transition-all group"
                    >
                      <div className="text-xl mb-3">
                        {item.icon}
                      </div>

                      <h3 className="text-sm font-medium mb-1 group-hover:text-violet-300">
                        {item.title}
                      </h3>

                      <p className="text-xs text-gray-500">
                        {item.description}
                      </p>
                    </button>
                  )
                )}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-8">

              {messages.map((msg: Message, index: number) => (
                <div
                  key={index}
                  className="flex gap-4"
                >

                  {/* Avatar */}
                  <div
                    className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center ${
                      msg.role === 'ai'
                        ? 'bg-violet-500/20 text-violet-400'
                        : 'bg-white/10 text-gray-300'
                    }`}
                  >
                    {msg.role === 'ai' ? (
                      <Bot size={19} />
                    ) : (
                      <User size={19} />
                    )}
                  </div>

                  {/* Message Content */}
                  <div className="flex-1 pt-1 min-w-0">

                    <p className="text-sm font-semibold mb-2">
                      {msg.role === 'ai' ? 'Nexus AI' : 'You'}
                    </p>

                    {msg.role === 'ai' ? (
                      <>
                        <MarkdownMessage content={msg.content} />
                        {!!msg.products?.length && (
                          <section className="mt-4 min-w-0" aria-label="Products from Nexora">
                            <p className="mb-2 text-xs font-medium text-gray-400">Products mentioned</p>
                            <div className="flex max-w-full snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-3">
                              {msg.products.map(product => (
                                <AIProductCard key={product.productId} product={product} />
                              ))}
                            </div>
                            <p className="text-[11px] leading-4 text-gray-500">
                              {msg.historical
                                ? 'Cards reflect the catalogue when this chat was reopened. Earlier message text may contain old prices.'
                                : 'Prices and availability may change. See the product page for current details.'}
                            </p>
                          </section>
                        )}
                      </>
                    ) : (
                      <p className="text-sm text-gray-300 leading-7 whitespace-pre-wrap break-words">
                        {msg.content}
                      </p>
                    )}

                  </div>
                </div>
              ))}

              {/* AI Typing Indicator */}
              {isTyping && (
                <div className="flex gap-4" role="status" aria-live="polite">
                  <div className="w-9 h-9 rounded-xl shrink-0 flex items-center justify-center bg-violet-500/20 text-violet-400">
                    <Bot size={19} />
                  </div>
                  <div className="flex-1 pt-1">
                    <p className="text-sm font-semibold mb-2">Nexus AI</p>
                    <div className="flex items-center gap-3 text-sm text-gray-400">
                      <span className="flex items-center gap-1" aria-hidden="true">
                        <span className="w-2 h-2 rounded-full bg-violet-400 animate-bounce [animation-delay:-0.3s]" />
                        <span className="w-2 h-2 rounded-full bg-violet-400 animate-bounce [animation-delay:-0.15s]" />
                        <span className="w-2 h-2 rounded-full bg-violet-400 animate-bounce" />
                      </span>
                      Nexus is thinking...
                    </div>
                  </div>
                </div>
              )}

              {/* Scroll Button */}
              <div className="flex justify-center">
                <button
                  onClick={scrollToBottom}
                  className="text-gray-500 hover:text-white"
                >
                  <ArrowDown size={18} />
                </button>
              </div>

              <div ref={messagesEndRef} />

            </div>
          )}
        </div>

        {/* Input Area */}
        <div className="px-5 pb-6 pt-3 shrink-0">
          <div className="max-w-3xl mx-auto">

            <div className="bg-[#18181b] border border-white/10 focus-within:border-violet-500/50 rounded-2xl p-3 transition-all shadow-xl">

              <textarea
                value={message}
                onChange={(
                  e: React.ChangeEvent<HTMLTextAreaElement>
                ) => setMessage(e.target.value)}

                onKeyDown={(
                  e: React.KeyboardEvent<HTMLTextAreaElement>
                ) => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    handleSend();
                  }
                }}

                placeholder={
                  authLoading
                    ? 'Checking your session...'
                    : isConnected
                    ? 'Message Nexus AI...'
                    : 'Waiting for server connection...'
                }

                rows={2}
                disabled={!isConnected || isClearing || isLoading || authLoading}
                maxLength={2000}

                className="w-full bg-transparent text-sm text-white placeholder:text-gray-600 resize-none outline-none px-2 py-1 disabled:cursor-not-allowed"
              />

              <div className="flex items-center justify-between mt-2">

                <div className="flex items-center gap-2">

                  <button className="p-2 text-gray-500 hover:text-white hover:bg-white/5 rounded-lg">
                    <Paperclip size={18} />
                  </button>

                  <span className="text-xs text-gray-600">
                    AI Assistant
                  </span>

                </div>

                <div className="flex items-center gap-2">

                  <button className="p-2 text-gray-500 hover:text-white rounded-lg">
                    <Mic size={18} />
                  </button>

                  {/* Send Button */}
                  <button
                    onClick={handleSend}
                    disabled={!message.trim() || !isConnected || blocked}
                    className="w-9 h-9 flex items-center justify-center bg-violet-600 hover:bg-violet-500 disabled:opacity-30 disabled:cursor-not-allowed rounded-xl transition"
                  >
                    <Send size={17} />
                  </button>

                </div>
              </div>
            </div>

            <p className="text-center text-[11px] text-gray-600 mt-3">
              Nexus AI can make mistakes. Verify important information.
            </p>

          </div>
        </div>
      </main>
    </div>
  );
};

export default Ai;
