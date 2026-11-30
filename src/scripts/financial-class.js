export function countsInReports(transaction){
 return !transaction.transferGroup && transaction.financialClass!=='loan_principal' && !transaction.debtAllocations?.length;
}
