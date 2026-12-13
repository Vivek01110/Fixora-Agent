import { postCaseMessageSchema, type CaseDetailResponse } from '@resolveai/shared';
import { MessageSquare, Send } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { usePostCaseMessage } from '../hooks/useCases';

export function CaseChatPanel({
  caseId,
  messages,
}: {
  caseId: string;
  messages: CaseDetailResponse['messages'];
}): React.JSX.Element {
  const postMutation = usePostCaseMessage(caseId);
  const [draft, setDraft] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setErrorMsg(null);
    const parsed = postCaseMessageSchema.safeParse({ content: draft });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Message cannot be empty');
      return;
    }
    postMutation.mutate(parsed.data, {
      onSuccess: () => setDraft(''),
      onError: (err) => setErrorMsg(err.message),
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
          Conversation
        </CardTitle>
        <CardDescription>
          Reply to agent questions or add details; new messages trigger intake and classification.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <p className="text-sm text-muted-foreground">No messages yet.</p>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-md border p-3 text-sm ${
                  msg.senderRole === 'agent' ? 'bg-muted/40' : 'bg-card'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                  <Badge variant={msg.senderRole === 'agent' ? 'secondary' : 'outline'}>
                    {msg.senderRole}
                  </Badge>
                  <span>{new Date(msg.createdAt).toLocaleTimeString()}</span>
                </div>
                <p className="whitespace-pre-wrap">{msg.content}</p>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-2">
          <textarea
            aria-label="Reply to case"
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Provide dates, IDs, expected vs actual behavior, or answer open questions..."
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
          {errorMsg ? (
            <p className="text-xs text-destructive" role="alert">
              {errorMsg}
            </p>
          ) : null}
          <Button type="submit" size="sm" disabled={postMutation.isPending}>
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {postMutation.isPending ? 'Sending...' : 'Send Message'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
