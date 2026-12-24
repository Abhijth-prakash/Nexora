import { getCheckoutCoupon } from "../../utils/checkoutAddressDraft";
import { ListSkeleton } from "../../loading/skeleton"
import React, { useEffect, useState, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { trackVisibleViewport, useMobile } from "../../utils/useMobile";
import { Minus, Send, Plus, MessageSquare, Search, Bot, Pencil, Trash2, X, ShoppingBag, Package, ShoppingCart, Wallet } from 'lucide-react';

import socket from '../../utils/socket';
import MarkdownMessage from '../../components/ai/MarkdownMessage';
import AIProductCard from '../../components/ai/AIProductCard';
import { ConversationApi } from '../../utils/api';
import { useAppDispatch, useAppSelector } from '../../redux/hooks';
import { getOrders } from '../../redux/features/orderSlice';
import { isLogoutPending } from '../../utils/customerSession';
import type { BaseConversation, AIProductCardData } from '../../utils/baseTypes';
import type { SendMessagePayload, ReceiveMessagePayload } from '../../utils/apiTypes';

type Message = {
  role: 'user' | 'ai';
  content: string;
  products?: AIProductCardData[];
  historical?: boolean;
};

type AiProps = { onClose?: () => void };

const Ai: React.FC<AiProps> = ({ onClose }) => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mobile = useMobile();
  const [minimized, setMinimized] = useState(false);
  useEffect(() => {
    if (mobile && dialogRef.current) return trackVisibleViewport(dialogRef.current);
  }, [mobile]);
  const { state } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  // Socket callbacks must preserve the current route's selection and checkout state.
  const routeRef = useRef({ searchParams, setSearchParams, state });
  routeRef.current = { searchParams, setSearchParams, state };
  const { user, logged, isStale, loggingOut } = useAppSelector(state => state.userData);
  const authReady = !isStale && !loggingOut && !isLogoutPending();
  const authLoading = !authReady;
  const userId = logged && user?._id ? String(user._id) : null;

  const [conversations, setConversations] = useState<BaseConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const busyRef = useRef(false);
  const sessionRef = useRef(0);
  const [chatError, setChatError] = useState('');
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [isConnected, setIsConnected] = useState(socket.connected);
  const [isTyping, setIsTyping] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const pendingRef = useRef(false);
  const queuedMessage = useRef<SendMessagePayload | null>(null);
  const connectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearQueuedMessage = () => {
    queuedMessage.current = null;
    if (connectTimer.current !== null) clearTimeout(connectTimer.current);
    connectTimer.current = null;
  };
  const [isClearing, setIsClearing] = useState(false);
  const clearingRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [showHistory, setShowHistory] = useState(false);
  const suggestions = [
    { icon: ShoppingBag, label: 'Find products', prompt: 'What products are available in Nexora?' },
    { icon: Package, label: 'Track my order', prompt: 'What is the status of my latest order?' },
    { icon: ShoppingCart, label: 'My cart', prompt: 'What is in my cart?' },
    { icon: Wallet, label: 'Wallet balance', prompt: 'What is my wallet balance?' },
  ];
  const blocked = isPending || isClearing || isLoading || authLoading;

  const selectActive = (id: string | null, updateUrl = true) => {
    activeRef.current = id;
    setActiveConversationId(id);
    if (!updateUrl) return;
    const route = routeRef.current;
    const params = new URLSearchParams(route.searchParams);
    if (id) params.set('conversation', id);
    else params.delete('conversation');
    if (params.toString() !== route.searchParams.toString()) {
      route.setSearchParams(params, { replace: true, preventScrollReset: true, state: route.state });
    }
  };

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
      setShowHistory(false);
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

  const handleSend = (value = message): void => {
    const trimmedMessage = value.trim();
    if (!trimmedMessage || authLoading || pendingRef.current || clearingRef.current || busyRef.current) return;
    if (trimmedMessage.length > 2000) {
      setChatError('Your message exceeds the maximum character limit.');
      return;
    }
    setChatError('');
    pendingRef.current = true;
    setIsPending(true);
    setMessages(prev => [...prev, { role: 'user', content: trimmedMessage }]);
    const cartCouponId = userId ? getCheckoutCoupon('cart') : undefined;
    const payload: SendMessagePayload = {
      message: trimmedMessage, conversationId: activeRef.current,
      ...(/^[a-f0-9]{24}$/i.test(cartCouponId ?? '') ? { cartCouponId } : {}),
    };
    setMessage('');
    if (socket.connected) {
      socket.emit('send-message', payload);
      return;
    }

    // Keep one local attempt until connection succeeds. Never put chat messages in Socket.IO's replay buffer.
    queuedMessage.current = payload;
    connectTimer.current = setTimeout(() => {
      clearQueuedMessage();
      pendingRef.current = false;
      setIsPending(false);
      setChatError('Could not connect to Nexus AI. Please send your message again.');
      setMessages(previous => previous.slice(0, -1));
      setMessage(payload.message);
    }, 8000);
    if (!socket.active) socket.connect();
  };

  useEffect(() => {
    if (!authReady) return;
    const session = ++sessionRef.current;
    const isCurrent = () => sessionRef.current === session;
    const savedId = routeRef.current.searchParams.get('conversation');
    selectActive(null, false);
    if (!userId) selectActive(null);
    setConversations([]);
    setMessages([]);
    setMessage('');
    setChatError('');
    setSearch('');
    setShowHistory(false);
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
    const handleConnect = () => {
      if (!isCurrent()) return;
      setIsConnected(true);
      const payload = queuedMessage.current;
      clearQueuedMessage();
      if (payload) socket.emit('send-message', payload);
    };
    const handleDisconnect = () => {
      setIsConnected(false);
      const queued = queuedMessage.current;
      clearQueuedMessage();
      if (queued) {
        setMessages(previous => previous.slice(0, -1));
        setMessage(queued.message);
        setChatError('Could not connect to Nexus AI. Please send your message again.');
      } else if (pendingRef.current) {
        setChatError('Connection lost. Reopen saved chats to check message status.');
      }
      resetProcessing();
      clearingRef.current = false;
      setIsClearing(false);
      if (!userId) selectActive(null);
    };
    const handleConnectError = () => {
      handleDisconnect();
      setChatError('Could not connect to Nexus AI. Please try again.');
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
      if (!reply || typeof reply.content !== 'string' || (reply.conversationId !== null && typeof reply.conversationId !== 'string')) {
        setChatError('Invalid AI response.');
        return;
      }
      const responseId = reply.conversationId === null ? null : String(reply.conversationId);
      const currentId = activeRef.current;
      if (userId && currentId === null && responseId !== null) {
        selectActive(responseId);
        void ConversationApi.getConversation(responseId)
          .then(response => {
            if (!isCurrent()) return;
            const conversation = response.data;
            setConversations(prev => prev.some(item => item._id === responseId) ? prev : [conversation, ...prev]);
          })
          .catch(() => {
            if (isCurrent()) setChatError('Unable to refresh the saved conversation list.');
          });
      } else if (responseId !== currentId || (userId !== null && responseId === null)) {
        setChatError('Unexpected conversation response. Please reopen your chat.');
        return;
      }
      if (reply.orderCancelled === true && userId) void dispatch(getOrders({}));
      setChatError('');
      setMessages(prev => [...prev, { role: 'ai', content: reply.content, products: Array.isArray(reply.products) ? reply.products : [] }]);
      if (responseId) {
        setConversations(prev => {
          const item = prev.find(c => c._id === responseId);
          return item ? [{ ...item, updatedAt: new Date().toISOString() }, ...prev.filter(c => c._id !== item._id)] : prev;
        });
      }
      // Keep sending locked until the final ai-typing:false event.
    };
    const handleChatError = (error: string) => {
      setChatError(typeof error === 'string' ? error : 'Unable to process your message.');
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
    socket.on('connect_error', handleConnectError);
    socket.on('receive-message', handleReceiveMessage);
    socket.on('conversation-created', handleConversationCreated);
    socket.on('chat-error', handleChatError);
    socket.on('ai-typing', handleAiTyping);
    socket.on('conversation-cleared', handleConversationCleared);
    socket.auth = { guest: !userId };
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
      socket.off('connect_error', handleConnectError);
      clearQueuedMessage();
      socket.off('receive-message', handleReceiveMessage);
      socket.off('conversation-created', handleConversationCreated);
      socket.off('chat-error', handleChatError);
      socket.off('ai-typing', handleAiTyping);
      socket.off('conversation-cleared', handleConversationCleared);
      socket.disconnect();
    };
  }, [authReady, dispatch, userId]);

  useEffect(() => {
    const messagePane = messagesEndRef.current?.parentElement;
    if (messagePane) messagePane.scrollTop = messagePane.scrollHeight;
  }, [messages, isTyping]);

  // Non-modal dialog: the rest of the website stays interactive.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.show();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  const closeChat = () => {
    if (onClose) {
      onClose();
      return;
    }
    const params = new URLSearchParams(window.location.search);
    params.delete('chat');
    navigate({ pathname: '/', search: params.toString() }, { replace: true });
  };

  const startNewChat = () => {
    if (blocked || !socket.connected) return;
    clearingRef.current = true;
    setIsClearing(true);
    setShowHistory(false);
    socket.emit('clear-conversation');
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="nexus-chat-title"
      aria-modal="false"
      onCancel={e => { e.preventDefault(); closeChat(); }}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); closeChat(); } }}
      className={`fixed left-auto top-auto z-[100] m-0 max-h-none overflow-hidden rounded-2xl border border-[#e8dedb] bg-[#f7f6f5] p-0 text-gray-900 shadow-2xl md:bottom-6 md:right-6 md:h-[min(600px,calc(100dvh_-_3rem))] md:w-[calc(100%_-_1.5rem)] md:max-w-[420px] max-md:bottom-[calc(var(--keyboard,0px)+max(12px,env(safe-area-inset-bottom)))] max-md:right-[max(4vw,env(safe-area-inset-right))] max-md:max-w-[calc(100vw-8vw-env(safe-area-inset-left)-env(safe-area-inset-right))] ${
        minimized ? "max-md:h-auto max-md:w-auto" : "max-md:w-[92vw] max-md:h-[min(65dvh,calc(var(--visible-height,100dvh)-2rem-env(safe-area-inset-bottom)))]"
      }`}
    >
      {mobile && minimized && <button type="button" onClick={() => setMinimized(false)} aria-label="Restore Nexus AI"
        className="flex min-h-12 items-center gap-2 bg-white px-4 text-sm font-semibold">
        <Bot size={20} className="text-[#ff5a1f]" /> Nexus AI
      </button>}
      <div className={`flex h-full min-h-0 min-w-0 flex-col overflow-hidden ${minimized ? 'max-md:hidden' : ''}`}>
        <header className="shrink-0 border-b border-[#e8dedb] bg-white shadow-sm">
          <div className="flex w-full items-center gap-2 px-3 py-3 max-md:gap-0 max-md:p-1.5 max-md:[&>button]:grid max-md:[&>button]:size-11 max-md:[&>button]:place-items-center">
            <div className="relative flex h-11 w-11 shrink-0 max-md:hidden items-center justify-center rounded-full bg-[#ff624d] text-white">
              <Bot size={25} strokeWidth={1.8} />
              <span className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white ${isConnected && !authLoading ? 'bg-green-500' : 'bg-gray-400'}`} />
            </div>
            <div className="min-w-0 flex-1 max-md:pl-1.5">
              <h1 id="nexus-chat-title" className="text-base font-bold leading-5 text-gray-900">Nexus AI</h1>
              <p className="mt-0.5 truncate text-xs text-gray-500">{authLoading ? 'Connecting…' : isConnected ? 'Nexora shopping assistant' : 'Offline'}</p>
            </div>
            <button type="button" onClick={() => setShowHistory(v => !v)} aria-label="Chat history" title="Chat history" aria-expanded={showHistory} className={`shrink-0 rounded-full p-2 text-sm transition ${showHistory ? 'bg-[#fff0ed] text-[#c23c2b]' : 'text-gray-600 hover:bg-[#f7f6f5]'}`}>
              <MessageSquare size={18} />
            </button>
            <button type="button" onClick={startNewChat} disabled={blocked || !isConnected} aria-label="New chat" title="New chat" className="shrink-0 rounded-full border border-[#f3c9c1] bg-[#fff0ed] p-2 text-[#b83b2c] hover:bg-[#ffe0d9] disabled:opacity-40">
              <Plus size={17} />
            </button>
            {mobile && <button type="button" aria-label="Minimize Nexus AI" onClick={() => setMinimized(true)}
              className="shrink-0 rounded-full text-gray-600"><Minus size={18} /></button>}
            <button type="button" onClick={closeChat} aria-label="Close Nexus AI" title="Close Nexus AI" className="shrink-0 rounded-full p-2 text-gray-500 transition hover:bg-[#fff0ed] hover:text-[#c23c2b] focus-visible:outline-2 focus-visible:outline-[#ff624d]">
              <X size={21} />
            </button>
          </div>
        </header>

        <div className="relative flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#f7f6f5]">
          {showHistory && (
            <section aria-label="Saved conversations" className="absolute inset-x-0 top-0 z-20 flex max-h-[75%] max-md:max-h-full max-md:overflow-y-auto flex-col border-b border-gray-200 bg-white p-4 shadow-lg sm:inset-x-auto sm:right-3 sm:top-3 sm:w-80 sm:max-w-[calc(100%_-_1.5rem)] sm:rounded-xl sm:border">
              <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-bold">Your chats</h2><button type="button" onClick={() => setShowHistory(false)} aria-label="Close chat history" className="rounded-lg p-2 hover:bg-gray-100"><X size={18} /></button></div>
              {userId ? <>
                <div className="mb-3 flex items-center gap-2 rounded-lg border border-gray-200 px-3"><Search size={15} className="text-gray-400" /><input value={search} onChange={e => setSearch(e.target.value)} aria-label="Search chats" placeholder="Search chats" className="min-w-0 flex-1 py-2 text-base md:text-sm outline-none" /></div>
                <div className="min-h-0 overflow-y-auto">
                  {conversations.filter(item => item.title.toLowerCase().includes(search.toLowerCase())).map(item => (
                    <div key={item._id} className={`flex items-center rounded-lg ${activeConversationId === item._id ? 'bg-[#fff0ed]' : 'hover:bg-gray-50'}`}>
                      <button type="button" disabled={blocked} onClick={() => void openConversation(item._id)} title={item.title} className="min-w-0 flex-1 truncate px-3 py-3 text-left text-sm disabled:opacity-50">{item.title}</button>
                      <button type="button" disabled={blocked} onClick={() => void handleRename(item._id, item.title)} aria-label={`Rename ${item.title}`} className="p-2 text-gray-500 hover:text-[#d64432] disabled:opacity-40"><Pencil size={14} /></button>
                      <button type="button" disabled={blocked} onClick={() => void handleDelete(item._id)} aria-label={`Delete ${item.title}`} className="p-2 text-gray-500 hover:text-red-600 disabled:opacity-40"><Trash2 size={14} /></button>
                    </div>
                  ))}
                  {!conversations.filter(item => item.title.toLowerCase().includes(search.toLowerCase())).length && (isLoading ? <ListSkeleton label="Loading chats" count={2} /> : <p className="p-3 text-xs text-gray-500">No matching chats.</p>)}
                </div>
              </> : <p className="text-sm text-gray-500">Sign in to save and reopen your conversations.</p>}
            </section>
          )}
          <div className="min-h-0 min-w-0 max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-5 sm:px-4 max-md:py-3" role="log" aria-label="Conversation">
            {chatError && <p role="alert" className="mb-4 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">{chatError}</p>}
            {messages.length === 0 && (isLoading || authLoading) ? (
              <ListSkeleton label="Loading chat messages" count={3} />
            ) : (
              <div className="space-y-5">
                {messages.length === 0 && (
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ff624d] text-white"><Bot size={20} /></div>
                    <div className="min-w-0 max-w-[calc(100%_-_46px)]">
                      <p className="mb-1 ml-1 text-xs font-medium text-gray-500">Nexus AI</p>
                      <div className="rounded-2xl rounded-tl-sm border border-[#eee7e4] bg-white px-4 py-3 shadow-sm">
                        <p className="mb-1 text-sm font-semibold text-gray-900">Hi{userId && user?.name ? `, ${user.name.split(' ')[0]}` : ' there'}! 👋</p>
                        <p className="text-sm leading-6 text-gray-700">Welcome to Nexora! I'm your shopping assistant. How can I help you today?</p>
                        {!userId && <p className="mt-2 text-xs leading-5 text-gray-500">Sign in for help with your orders, cart and wallet.</p>}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2" aria-label="Quick replies">
                        {suggestions.filter(({ label }) => userId || label === 'Find products').map(({ icon: Icon, label, prompt }) => (
                          <button key={label} type="button" disabled={blocked} onClick={() => handleSend(prompt)} className="inline-flex items-center gap-1.5 rounded-full border border-[#f1c3ba] bg-white px-3 py-2 text-xs font-medium text-[#b83b2c] transition hover:bg-[#fff0ed] disabled:opacity-50"><Icon size={15} />{label}</button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                {messages.map((msg, index) => msg.role === 'user' ? (
                  <div key={index} className="flex justify-end">
                    <div className="min-w-0 max-w-[85%]">
                      <p className="mb-1 mr-1 text-right text-xs font-medium text-gray-500">You</p>
                      <div className="rounded-2xl rounded-tr-sm border border-[#ffd1c8] bg-[#ffe4de] px-4 py-3 text-sm leading-6 text-gray-900 whitespace-pre-wrap [overflow-wrap:anywhere] shadow-sm">{msg.content}</div>
                    </div>
                  </div>
                ) : (
                  <div key={index} className="flex min-w-0 items-start gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ff624d] text-white"><Bot size={20} /></div>
                    <div className={`min-w-0 max-w-[calc(100%_-_46px)] ${msg.products?.length ? 'w-full' : ''}`}>
                      <p className="mb-1 ml-1 text-xs font-medium text-gray-500">Nexus AI</p>
                      <div className="min-w-0 max-w-full overflow-hidden rounded-2xl rounded-tl-sm border border-[#eee7e4] bg-white px-4 py-3 shadow-sm"><MarkdownMessage content={msg.content} /></div>
                      {!!msg.products?.length && (
                        <section className="mt-3 min-w-0" aria-label="Products from Nexora">
                          <p className="mb-2 text-xs font-semibold text-gray-600">Products mentioned</p>
                          <div className="flex min-w-0 max-w-full snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2">
                            {msg.products.map(product => <AIProductCard key={product.productId} product={product} />)}
                          </div>
                          <p className="mt-1 text-[11px] leading-4 text-gray-500">{msg.historical ? 'Cards show refreshed catalogue data. Earlier text may contain old prices.' : 'See the product page for current prices and availability.'}</p>
                        </section>
                      )}
                    </div>
                  </div>
                ))}
                {(isTyping || isPending) && (
                  <div className="flex items-center gap-2.5" role="status" aria-label={isConnected ? "Nexus is replying" : "Connecting to Nexus AI"}>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ff624d] text-white"><Bot size={20} /></div>
                    <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-[#eee7e4] bg-white px-4 py-4 shadow-sm">
                      {[0, 1, 2].map(i => <span key={i} style={{ animationDelay: `${i * 120}ms` }} className="h-2 w-2 animate-bounce rounded-full bg-[#ff624d] motion-reduce:animate-none" />)}
                    </div>
                  </div>
                )}
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
          <footer className="shrink-0 border-t border-[#e8dedb] bg-white px-3 pt-3 pb-[max(8px,env(safe-area-inset-bottom))] max-md:p-2">
            <form onSubmit={e => { e.preventDefault(); handleSend(); }} className="flex items-end gap-2">
              <textarea aria-label="Message Nexus AI" value={message} onChange={e => setMessage(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); handleSend(); } }} rows={1} maxLength={2000} disabled={blocked} placeholder={authLoading ? 'Connecting…' : !isConnected ? 'Send to reconnect…' : 'Type a message…'} className="min-h-12 min-w-0 flex-1 resize-none rounded-3xl border border-gray-200 bg-[#f7f6f5] px-4 py-3 text-base leading-6 text-gray-900 outline-none placeholder:text-gray-500 focus:border-[#ff624d] disabled:opacity-50 md:text-sm" />
              <button type="submit" aria-label="Send message" disabled={blocked || !message.trim()} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#ff624d] text-white shadow-sm transition hover:bg-[#ed5744] disabled:opacity-40"><Send size={20} /></button>
            </form>
            <p className="mt-2 max-md:mt-1 text-center text-[10px] text-gray-500">Nexus AI · Verify important details.</p>
          </footer>
        </div>
      </div>
    </dialog>
  );
};

export default Ai;
