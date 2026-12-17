import type { OperatorTransaction } from "@/lib/contracts/wallet"
import { money, time } from "@/lib/format"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

export function TransactionsTable({
  transactions,
  empty,
}: {
  transactions: OperatorTransaction[] | null
  empty: string
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Time</TableHead>
          <TableHead>Type</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead className="text-right">Balance</TableHead>
          <TableHead>Round</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {(transactions ?? []).slice(0, 50).map((tx) => (
          <TableRow key={tx.id}>
            <TableCell className="font-mono text-xs">{time(tx.at)}</TableCell>
            <TableCell>
              <Badge variant={tx.type === "bet" ? "secondary" : "outline"}>
                {tx.type}
              </Badge>
              {tx.rolledBack ? (
                <Badge variant="destructive" className="ml-1">
                  rolled back
                </Badge>
              ) : null}
            </TableCell>
            <TableCell className="text-right font-mono">
              {tx.type === "bet" ? "−" : "+"}
              {money(tx.amount)}
            </TableCell>
            <TableCell className="text-right font-mono">
              {money(tx.balanceAfter)}
            </TableCell>
            <TableCell className="font-mono text-xs text-muted-foreground">
              {tx.roundId?.slice(0, 8) ?? "—"}
            </TableCell>
          </TableRow>
        ))}
        {transactions?.length === 0 ? (
          <TableRow>
            <TableCell colSpan={5} className="text-center text-muted-foreground">
              {empty}
            </TableCell>
          </TableRow>
        ) : null}
      </TableBody>
    </Table>
  )
}
