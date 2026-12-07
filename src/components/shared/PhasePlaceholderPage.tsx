import { Link } from 'react-router-dom';
import { ArrowLeft, Construction } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getDefaultRouteForRole } from '@/components/layout/navigation';
import { useAuth } from '@/hooks/useAuth';

interface PhasePlaceholderPageProps {
  title: string;
  phase: 'Fase 3' | 'Fase 4' | 'Fase 5';
  description: string;
}

export function PhasePlaceholderPage({
  title,
  phase,
  description,
}: PhasePlaceholderPageProps) {
  const { profile } = useAuth();
  const backPath = profile ? getDefaultRouteForRole(profile.peran) : '/';
  const backLabel = profile ? 'Kembali ke Beranda Peran' : 'Kembali ke Slot Kampus';

  return (
    <div className="mx-auto max-w-2xl py-6">
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="warning">Segera di {phase}</Badge>
            <Badge variant="outline">Rute Terhubung</Badge>
          </div>
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-campus-blue">
              <Construction className="size-5" aria-hidden="true" />
            </span>
            <div>
              <CardTitle className="text-lg text-primary">{title}</CardTitle>
              <CardDescription className="mt-1">{description}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-xs text-muted-foreground">
            Modul ini dijadwalkan pada {phase} sesuai increment SRS SIPARKIR.
          </p>
          <Button asChild variant="navy" className="min-h-11">
            <Link to={backPath}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>{backLabel}</span>
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
