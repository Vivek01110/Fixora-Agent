import type { CaseFileSummary } from '@resolveai/shared';
import { HelpCircle, Sparkles } from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';

interface RequesterFollowUpCardProps {
  openQuestions: CaseFileSummary['openQuestions'];
  suggestedReplies: string[];
  onSelectSuggestion: (text: string) => void;
}

export function RequesterFollowUpCard({
  openQuestions,
  suggestedReplies,
  onSelectSuggestion,
}: RequesterFollowUpCardProps): React.JSX.Element | null {
  if (openQuestions.length === 0 && suggestedReplies.length === 0) {
    return null;
  }

  return (
    <Card className="border-amber-200 bg-amber-50/40">
      <CardHeader>
        <div className="flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-amber-700" aria-hidden="true" />
          <CardTitle className="text-lg text-slate-900">
            Follow-Up Questions From ResolveAI
          </CardTitle>
        </div>
        <CardDescription>
          Pick a suggested answer below or write a quick reply in your own words.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {openQuestions.length > 0 ? (
          <ul className="space-y-2">
            {openQuestions.map((q) => (
              <li
                key={q.id}
                className="rounded-md border border-amber-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900"
              >
                {q.question}
              </li>
            ))}
          </ul>
        ) : null}

        {suggestedReplies.length > 0 ? (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Sparkles className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
              Suggested quick replies (click to fill your answer):
            </p>
            <div className="flex flex-wrap gap-2">
              {suggestedReplies.map((option) => (
                <Button
                  key={option}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto whitespace-normal bg-white py-1.5 text-left text-xs"
                  onClick={() => onSelectSuggestion(option)}
                >
                  {option}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
