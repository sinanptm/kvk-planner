import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function PasswordExpired({ onLogout }: { onLogout: () => void }) {
  return (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle>Password no longer valid</CardTitle>
        <CardDescription>The admin password was changed. Log in again.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={onLogout}>Log in again</Button>
      </CardContent>
    </Card>
  );
}
