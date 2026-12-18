import { useState } from 'react';
import { Check, MessageSquare, Star, Trash2 } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, deleteDoc, doc, getDocs, limit, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../hooks/useAuth';
import { formatShortDate } from '../lib/format';
import { useToastStore } from '../store/toastStore';
import type { ProductQuestion, Review } from '../types/store';

export default function AdminReviews() {
  const { user, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);

  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [answerMap, setAnswerMap] = useState<Record<string, string>>({});

  const { data: reviews = [] } = useQuery<Review[]>({
    queryKey: ['admin-reviews', isAdmin],
    enabled: isAdmin,
    queryFn: async () => {
      const snap = await getDocs(query(collection(db, 'reviews'), limit(60)));
      return snap.docs.map((d) => ({ ...(d.data() as Review), id: d.id }));
    },
  });

  const { data: questions = [] } = useQuery<ProductQuestion[]>({
    queryKey: ['admin-questions', isAdmin],
    enabled: isAdmin,
    queryFn: async () => {
      const snap = await getDocs(query(collection(db, 'productQuestions'), limit(60)));
      return snap.docs.map((d) => ({ ...(d.data() as ProductQuestion), id: d.id }));
    },
  });

  const handleSaveReviewReply = async (rev: Review, approved = true) => {
    const reply = (replyMap[rev.id] ?? rev.adminReply ?? '').trim();
    await updateDoc(doc(db, 'reviews', rev.id), {
      approved,
      ...(reply ? { adminReply: reply } : {}),
    });
    await queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
    pushToast('Review updated', 'success');
  };

  const handleDeleteReview = async (id: string) => {
    await deleteDoc(doc(db, 'reviews', id));
    await queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
    pushToast('Review deleted', 'info');
  };

  const handleAnswerQuestion = async (q: ProductQuestion) => {
    const ans = (answerMap[q.id] || '').trim();
    if (!ans) return;
    await updateDoc(doc(db, 'productQuestions', q.id), {
      answer: ans,
      answeredBy: user?.email || 'RODROW Support',
      answeredAt: serverTimestamp(),
    });
    await queryClient.invalidateQueries({ queryKey: ['admin-questions'] });
    pushToast('Answer published', 'success');
  };

  const handleDeleteQuestion = async (id: string) => {
    await deleteDoc(doc(db, 'productQuestions', id));
    await queryClient.invalidateQueries({ queryKey: ['admin-questions'] });
    pushToast('Question removed', 'info');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#081B33]">Reviews &amp; Customer Q&amp;A</h1>
        <p className="text-xs text-slate-500">Approve/reply to verified buyer reviews and answer pre-sale questions.</p>
      </div>

      {/* Reviews */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-[#081B33]">Verified Buyer Reviews ({reviews.length})</h2>
        {reviews.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">No customer reviews submitted yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 space-y-3">
            {reviews.map((rev) => (
              <div key={rev.id} className="pt-3 first:pt-0 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#081B33]">{rev.userName}</span>
                    <span className="inline-flex items-center gap-0.5 font-mono text-[#FF5500]">
                      <Star className="w-3 h-3 fill-[#FF5500]" /> {rev.rating}
                    </span>
                    <span className="text-[11px] text-slate-400">Product: {rev.productId}</span>
                  </div>
                  <button type="button" onClick={() => void handleDeleteReview(rev.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-slate-600">{rev.comment}</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyMap[rev.id] ?? rev.adminReply ?? ''}
                    onChange={(e) => setReplyMap((m) => ({ ...m, [rev.id]: e.target.value }))}
                    placeholder="Official store reply..."
                    className="flex-1 h-8 px-2.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveReviewReply(rev, true)}
                    className="h-8 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3" /> Save Reply
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Customer Q&A */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#FF5500]" />
          <h2 className="text-sm font-bold text-[#081B33]">Customer Questions ({questions.length})</h2>
        </div>
        {questions.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">No customer questions in queue.</p>
        ) : (
          <div className="divide-y divide-slate-100 space-y-3">
            {questions.map((q) => (
              <div key={q.id} className="pt-3 first:pt-0 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-[#081B33]">Q: {q.question}</p>
                  <button type="button" onClick={() => void handleDeleteQuestion(q.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  By {q.userName} · Product: {q.productId} · {formatShortDate(q.createdAt)}
                </p>
                {q.answer ? (
                  <p className="bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded-lg">A: {q.answer}</p>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={answerMap[q.id] || ''}
                      onChange={(e) => setAnswerMap((m) => ({ ...m, [q.id]: e.target.value }))}
                      placeholder="Write official answer..."
                      className="flex-1 h-8 px-2.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAnswerQuestion(q)}
                      className="h-8 px-3 rounded-lg bg-[#FF5500] text-white text-xs font-semibold cursor-pointer"
                    >
                      Reply
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
