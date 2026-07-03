from typing import Dict, List, Any, Optional, Tuple
import numpy as np, pandas as pd, re
from sklearn.ensemble import IsolationForest
import warnings
import logging

logger = logging.getLogger('loan_application')

warnings.filterwarnings(
    "ignore",
    message="Could not infer format, so each element will be parsed individually, falling back to `dateutil`.",
    category=UserWarning
)
warnings.filterwarnings("ignore", category=UserWarning)

def _best_value(field: Any) -> Any:
    """Return a normalized scalar from an Azure DI field node (or plain value)."""
    if not isinstance(field, dict):
        return field
    for key in ("valueDateTime", "valueDate", "valueTime",
                "valueNumber", "valueInteger", "valueBoolean", "valueString"):
        if key in field:
            return field[key]
    if "valueCurrency" in field and isinstance(field["valueCurrency"], dict):
        return field["valueCurrency"].get("amount", field.get("content"))
    if "content" in field:
        return field["content"]
    if "valueObject" in field:
        return {k: _best_value(v) for k, v in field["valueObject"].items()}
    return None

def _to_float(x) -> Optional[float]:
    try:
        return float(x) if x is not None else None
    except Exception:
        try:
            s = str(x).strip().replace("$","").replace(",","")
            return float(s)
        except Exception:
            return None

def _to_dt(x) -> Optional[pd.Timestamp]:
    if x is None:
        return None
    try:
        return pd.to_datetime(x, errors="coerce")
    except Exception:
        return None

def _to_datetime_series(series: pd.Series) -> pd.Series:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        return pd.to_datetime(series, errors="coerce")


_DEPOSIT_KEYS   = {"DepositAmount", "Deposits", "Credit", "CreditAmount", "CreditValue", "CreditAmt"}
_WITHDRAW_KEYS  = {"WithdrawalAmount", "Withdrawals", "Debit", "DebitAmount", "DebitValue", "Withdrawal"}
_DATE_KEYS      = {"Date", "TransactionDate", "PostedDate"}
_DESC_KEYS      = {"Description", "Details", "Memo", "TransactionDescription"}
_GENERIC_AMT    = {"Amount", "TransactionAmount", "TxnAmount", "Amt", "Value"}

_PERIOD_START_KEYS = {
    "StatementStartDate", "PeriodStartDate", "StartDate", "FromDate",
    "StatementPeriodStartDate", "OpeningDate"
}
_PERIOD_END_KEYS = {
    "StatementEndDate", "PeriodEndDate", "EndDate", "ToDate",
    "StatementPeriodEndDate", "StatementDate", "ClosingDate"
}

_DEPOSIT_HINTS  = {"deposit", "direct deposit", "refund", "reversal", "interest", "incoming", "credit"}
_WITHDRAW_HINTS = {"withdrawal", "payment", "purchase", "debit", "fee", "charge", "atm", "pos", "bill", "transfer out", "wire out"}
_DIRECTION_FIELDS = ("CreditOrDebit", "Type", "TransactionType", "Indicator", "Direction", "CRDR", "DrCr")

def _pick_first(d: dict, keys: set) -> Optional[str]:
    for k in keys:
        if k in d:
            return k
    return None

def _infer_direction_from_fields(tx: dict) -> Optional[str]:
    for f in _DIRECTION_FIELDS:
        if f in tx:
            val = str(_best_value(tx[f])).strip().lower()
            if val in {"credit", "cr", "c", "in", "deposit"}:
                return "deposit"
            if val in {"debit", "dr", "d", "out", "withdrawal"}:
                return "withdrawal"
    return None

def _infer_direction_from_description(desc: Optional[str]) -> Optional[str]:
    if not desc:
        return None
    s = desc.lower()
    if any(h in s for h in _DEPOSIT_HINTS):
        return "deposit"
    if any(h in s for h in _WITHDRAW_HINTS):
        return "withdrawal"
    return None

def _get_documents(root: dict) -> List[dict]:
    if isinstance(root.get("documents"), list):
        return root["documents"]
    ar = root.get("analyzeResult", {})
    if isinstance(ar.get("documents"), list):
        return ar["documents"]
    res = root.get("result", {})
    if isinstance(res.get("documents"), list):
        return res["documents"]
    return []

# def _extract_transactions_node_list_azure(fields: dict) -> List[dict]:
#     nodes: List[dict] = []
#     accounts_node = fields.get("Accounts")
#     if isinstance(accounts_node, dict) and accounts_node.get("type") == "array":
#         for acct in accounts_node.get("valueArray", []):
#             acct_obj = (acct or {}).get("valueObject", {}) or {}
#             tx_node = acct_obj.get("Transactions")
#             if isinstance(tx_node, dict) and tx_node.get("type") == "array":
#                 nodes.append(tx_node)
#     if isinstance(fields.get("Transactions"), dict) and fields["Transactions"].get("type") == "array":
#         nodes.append(fields["Transactions"])
#     return nodes

def _normalize_tx_row_strict(tx_obj: dict) -> dict:
    
    row = {"Date": "", "Description": "", "WithdrawalAmount": 0.0, "DepositAmount": 0.0}

    # Date
    k = _pick_first(tx_obj, _DATE_KEYS)
    if k:
        v = _best_value(tx_obj[k])
        row["Date"] = "" if v is None else str(v)

    # Description
    k = _pick_first(tx_obj, _DESC_KEYS)
    if k:
        v = _best_value(tx_obj[k])
        row["Description"] = "" if v is None else str(v)

    dep_k = _pick_first(tx_obj, _DEPOSIT_KEYS)
    if dep_k:
        val = _to_float(_best_value(tx_obj[dep_k])) or 0.0
        row["DepositAmount"] = abs(val)

    with_k = _pick_first(tx_obj, _WITHDRAW_KEYS)
    if with_k:
        val = _to_float(_best_value(tx_obj[with_k])) or 0.0
        row["WithdrawalAmount"] = abs(val)

    # If both zero so far, try generic amount + direction inference
    if row["DepositAmount"] == 0.0 and row["WithdrawalAmount"] == 0.0:
        amt_key = _pick_first(tx_obj, _GENERIC_AMT)
        if amt_key:
            amt = _to_float(_best_value(tx_obj[amt_key]))
            if amt is not None:
                direct = _infer_direction_from_fields(tx_obj) or _infer_direction_from_description(row["Description"])
                if direct == "deposit":
                    row["DepositAmount"] = abs(amt)
                elif direct == "withdrawal":
                    row["WithdrawalAmount"] = abs(amt)
                else:
                    if amt < 0:
                        row["WithdrawalAmount"] = abs(amt)
                    else:
                        row["DepositAmount"] = amt

    # If both explicit fields exist, keep both as positive
    if dep_k and with_k:
        row["DepositAmount"] = abs(_to_float(_best_value(tx_obj[dep_k])) or 0.0)
        row["WithdrawalAmount"] = abs(_to_float(_best_value(tx_obj[with_k])) or 0.0)

    return row

def _extract_transactions_df_from_data(data: dict) -> pd.DataFrame:
    rows: List[dict] = []

    
    # documents = _get_documents(data)
    # logger.debug("Extracting transactions from documents: %s", documents)
    # for doc in documents:
    #     fields = doc.get("fields", {}) or {}
    #     for tx_array_node in _extract_transactions_node_list_azure(fields):
    #         for item in tx_array_node.get("valueArray", []):
    #             tx_obj = (item or {}).get("valueObject", {}) or {}
    #             rows.append(_normalize_tx_row_strict(tx_obj))

    if not rows:
        logger.debug("No top level transactions found in documents. Going to account transactions.")
        accts = data.get("Accounts")
        if isinstance(accts, list):
            for acct in accts:
                tx_list = (acct or {}).get("Transactions")
                if isinstance(tx_list, list):
                    for tx in tx_list:
                        if isinstance(tx, dict):
                            rows.append(_normalize_tx_row_strict(tx))

        # Top-level "Transactions": [ ... ]
        # if not rows and isinstance(data.get("Transactions"), list):
        #     logger.debug("Extracting transactions from top-level 'Transactions' list.")
        #     for tx in data["Transactions"]:
        #         if isinstance(tx, dict):
        #             rows.append(_normalize_tx_row_strict(tx))

    df = pd.DataFrame(rows, columns=["Date", "Description", "WithdrawalAmount", "DepositAmount"])
    return df

def detect_large_deposit_anomalies(
    df, deposit_col="DepositAmount", date_col="Date", desc_col="Description",
    contamination=None, min_rows_for_if=5, random_state=42,
    payroll_keywords=(
        "payroll","salary","wages","direct deposit","pay","paychex","adp","intuit payroll",
        "university", "university of", "university of ca", "uc", "ucla", "ucsd", "uc berkeley", "berkeley",
        "bursar", "financial aid", "scholarship", "fellowship", "stipend", "grant", "grant disbursement",
        "hr payroll", "hr", "payroll deposit", "deposit from university"
    ),
    payroll_multiplier=5.0, min_payroll_obs=2,
    amount_tol=0.02, min_recurrences=3, enforce_periodicity=True,
    biweekly_days=(12,16), monthly_days=(26,35),
    # small-sample fallback knobs:
    small_n_ratio=4.0, small_n_share=0.80, small_n_iqr_mult=1.0, small_n_cutover=3
):
    work = df.copy()

    def _to_numeric(v):
        if pd.isna(v): return np.nan
        if isinstance(v,(int,float,np.number)): return float(v)
        s = str(v).strip().replace("$","").replace(",","")
        try: return float(s)
        except: return np.nan

    work[deposit_col] = work[deposit_col].map(_to_numeric).fillna(0.0).astype(float)

    # Dates
    if date_col in work.columns and not np.issubdtype(pd.Series(work[date_col]).dtype, np.datetime64):
        work[date_col] = _to_datetime_series(work[date_col])
    elif date_col not in work.columns:
        work[date_col] = pd.NaT

    # Positive deposits only
    mask_dep = work[deposit_col] > 0
    dep = work.loc[mask_dep, deposit_col].astype(float)
    if dep.empty:
        return work.iloc[0:0].assign(LargeDepositAnomaly=False, Reason="No positive deposits; nothing to evaluate.")

    # Payroll-like identification (with expanded keywords)
    if desc_col in work.columns:
        kw = re.compile("|".join([re.escape(k) for k in payroll_keywords]), flags=re.I)
        is_payroll_like = work[desc_col].fillna("").map(lambda s: bool(kw.search(str(s))))
    else:
        is_payroll_like = pd.Series(False, index=work.index)

    payroll_kw_mask = mask_dep & is_payroll_like
    payroll_kw_deps = work.loc[payroll_kw_mask, [date_col, deposit_col]].dropna(subset=[deposit_col])
    typical_payroll_kw = float(payroll_kw_deps[deposit_col].median()) if len(payroll_kw_deps) >= min_payroll_obs else None

    # Cluster recurring amounts (periodicity enforced)
    dep_df = work.loc[mask_dep, [date_col, deposit_col]].copy().sort_values([deposit_col, date_col]).reset_index()
    clusters = []
    if not dep_df.empty:
        current = {'indices':[int(dep_df.loc[0,'index'])],
                   'amounts':[float(dep_df.loc[0,deposit_col])],
                   'dates':[pd.to_datetime(dep_df.loc[0,date_col]) if pd.notna(dep_df.loc[0,date_col]) else pd.NaT]}
        def _rel(a,b): return abs(a-b)/max(abs(a),abs(b),1e-9)
        for i in range(1,len(dep_df)):
            prev = current['amounts'][-1]
            idx  = int(dep_df.loc[i,'index'])
            amt  = float(dep_df.loc[i,deposit_col])
            dte  = pd.to_datetime(dep_df.loc[i,date_col]) if pd.notna(dep_df.loc[i,date_col]) else pd.NaT
            if _rel(amt, prev) <= amount_tol:
                current['indices'].append(idx); current['amounts'].append(amt); current['dates'].append(dte)
            else:
                clusters.append(current); current={'indices':[idx],'amounts':[amt],'dates':[dte]}
        clusters.append(current)

    def _is_periodic(dates_sorted, bi=(12,16), mo=(26,35)):
        gaps=[]
        for i in range(1,len(dates_sorted)):
            if pd.isna(dates_sorted[i-1]) or pd.isna(dates_sorted[i]): continue
            gaps.append((dates_sorted[i]-dates_sorted[i-1]).days)
        if not gaps: return False
        bi_ok = sum(bi[0] <= g <= bi[1] for g in gaps)/len(gaps) >= 0.5
        mo_ok = sum(mo[0] <= g <= mo[1] for g in gaps)/len(gaps) >= 0.5
        return bi_ok or mo_ok

    recurring_candidates=[]
    for cl in clusters:
        if len(cl['indices']) >= min_recurrences:
            dates_sorted = sorted([d for d in cl['dates'] if not pd.isna(d)])
            if not enforce_periodicity or _is_periodic(dates_sorted, biweekly_days, monthly_days):
                recurring_candidates.append({
                    'indices':cl['indices'],
                    'median_amount':float(np.median(cl['amounts'])),
                    'count':len(cl['indices'])
                })

    if recurring_candidates:
        recurring_candidates.sort(key=lambda x:(x['count'], x['median_amount']), reverse=True)
        typical_payroll_rec = recurring_candidates[0]['median_amount']
    else:
        typical_payroll_rec = None

    if typical_payroll_kw is not None and typical_payroll_rec is not None:
        rel = abs(typical_payroll_rec - typical_payroll_kw)/max(typical_payroll_kw,1e-9)
        typical_payroll = float(np.median([typical_payroll_kw, typical_payroll_rec])) if rel <= 0.02 else typical_payroll_kw
    else:
        typical_payroll = typical_payroll_kw if typical_payroll_kw is not None else typical_payroll_rec

    payroll_threshold = typical_payroll * payroll_multiplier if typical_payroll is not None else None

    # Robust stats
    Q1 = dep.quantile(0.25); Q3 = dep.quantile(0.75); IQR = Q3 - Q1
    iqr_mult = 1.5 if len(dep) > 3 else 1.0
    iqr_threshold = Q3 + iqr_mult * IQR

    median = float(dep.median())
    mad = float((dep - median).abs().median())
    if mad > 0:
        robust_z = 0.6745 * (dep - median) / mad
    else:
        robust_z = pd.Series(np.where(dep > median, np.inf, 0.0), index=dep.index)

    ratio_vs_median = dep / (median if median != 0 else 1.0)
    ratio_vs_q3 = dep / (Q3 if Q3 != 0 else 1.0)

    # Isolation Forest
    if len(dep) >= max(min_rows_for_if, 5):
        X = np.log1p(dep.values.reshape(-1,1))
        n=len(dep); contamination = np.clip(0.015 + 3.0/max(n,10), 0.01, 0.15)
        if_model = IsolationForest(n_estimators=400, contamination=contamination, random_state=random_state, bootstrap=True)
        if_model.fit(X)
        if_pred = if_model.predict(X); if_score = if_model.decision_function(X)
        if_flag_series = pd.Series(if_pred==-1, index=dep.index)
        if_score_series = pd.Series(if_score, index=dep.index)
    else:
        if_flag_series = pd.Series(False, index=dep.index)
        if_score_series = pd.Series(np.nan, index=dep.index)

    # Rules
    iqr_flag_series = dep > iqr_threshold
    payroll_flag_series = pd.Series(False, index=dep.index)
    if payroll_threshold is not None and payroll_threshold > 0:
        payroll_flag_series = dep > payroll_threshold

    small_n_flags = pd.Series(False, index=dep.index)
    if len(dep) <= small_n_cutover:
        dep_sorted = dep.sort_values(ascending=False)
        top_idx = dep_sorted.index[0]
        top_val = dep_sorted.iloc[0]
        second_val = dep_sorted.iloc[1] if len(dep_sorted) >= 2 else 0.0
        share = top_val / max(dep.sum(), 1e-9)
        if (second_val > 0 and top_val >= small_n_ratio * second_val) or (share >= small_n_share):
            small_n_flags.loc[top_idx] = True

    # ---------- KEY CHANGE: IF only counts when amount is LARGE (>= Q3) ----------
    high_side_gate = dep >= float(Q3)
    if_large_only = if_flag_series & high_side_gate
    # -----------------------------------------------------------------------------

    final_flag = if_large_only | iqr_flag_series | payroll_flag_series | small_n_flags

    out = work.loc[mask_dep].copy()
    out["IF_Anomaly"] = if_flag_series.values
    out["IF_Score"]   = if_score_series.values
    out["IQR_Anomaly"] = iqr_flag_series.values
    out["IQR_Threshold"] = iqr_threshold
    out["Payroll_Anomaly"] = payroll_flag_series.values
    out["Payroll_Typical"] = typical_payroll
    out["Payroll_Threshold"] = payroll_threshold
    out["SmallN_Anomaly"] = small_n_flags.values
    out["RobustZ"] = robust_z.values
    out["RatioVsMedian"] = ratio_vs_median.values
    out["RatioVsQ3"] = ratio_vs_q3.values
    out["LargeDepositAnomaly"] = final_flag.values

    def _reason(row):
        reasons=[]
        amt=row[deposit_col]
        if row["SmallN_Anomaly"]:
            reasons.append("dominates deposits in small sample (ratio/share rule)")
        if row["IQR_Anomaly"]:
            reasons.append(f"above IQR threshold (${row['IQR_Threshold']:,.2f})")
        if row["IF_Anomaly"] and amt >= float(Q3):
            reasons.append("flagged by Isolation Forest as unusual")
        if row.get("Payroll_Anomaly", False) and pd.notna(row.get("Payroll_Typical", np.nan)):
            tp=row["Payroll_Typical"]; mult=(amt/tp) if tp and tp>0 else np.nan
            if pd.notna(mult): reasons.append(f"{mult:.1f}× typical payroll (${tp:,.2f})")
        if np.isfinite(row["RobustZ"]) and abs(row["RobustZ"])>=3:
            reasons.append(f"robust Z≈{row['RobustZ']:.1f}")
        if row["RatioVsMedian"]>=5:
            reasons.append(f"{row['RatioVsMedian']:.1f}× median deposit")
        if not reasons:
            reasons.append("unusually large relative to account history")
        return f"${amt:,.2f} is " + ", ".join(reasons) + "."
    out["Reason"]=out.apply(_reason, axis=1)

    anomalies = out[out["LargeDepositAnomaly"]].copy().sort_values(by=deposit_col, ascending=False)

    cols=[]
    for c in ["Date", "Description", deposit_col, "LargeDepositAnomaly",
              "SmallN_Anomaly","Payroll_Anomaly","Payroll_Typical","Payroll_Threshold",
              "IQR_Anomaly","IQR_Threshold","IF_Anomaly","IF_Score",
              "RatioVsMedian","RatioVsQ3","RobustZ","Reason"]:
        if c in anomalies.columns: cols.append(c)
    return anomalies.loc[:, cols]

def _extract_statement_period_from_data(data: dict) -> Tuple[Optional[pd.Timestamp], Optional[pd.Timestamp]]:
    start_dt: Optional[pd.Timestamp] = None
    end_dt: Optional[pd.Timestamp] = None

    def _maybe_set(cur_val: Optional[pd.Timestamp], new_val_raw: Any) -> Optional[pd.Timestamp]:
        dt = _to_dt(_best_value(new_val_raw))
        if pd.isna(dt):
            return cur_val
        return cur_val or dt

    # Azure FR-style
    docs = _get_documents(data)
    for doc in docs:
        fields = doc.get("fields", {}) or {}
        for k in _PERIOD_START_KEYS:
            if k in fields:
                start_dt = _maybe_set(start_dt, fields[k])
                if start_dt is not None:
                    break
        for k in _PERIOD_END_KEYS:
            if k in fields:
                end_dt = _maybe_set(end_dt, fields[k])
                if end_dt is not None:
                    break

    # Plain normalized fallback
    if start_dt is None or end_dt is None:
        for k in _PERIOD_START_KEYS:
            if k in data:
                start_dt = _maybe_set(start_dt, data[k])
                break
        for k in _PERIOD_END_KEYS:
            if k in data:
                end_dt = _maybe_set(end_dt, data[k])
                break

    return (start_dt, end_dt)

def detect_old_statement_for_data(
    data: dict,
    df: pd.DataFrame,
    date_col: str = "Date",
    recent_window_days: int = 90
) -> Tuple[bool, Optional[str]]:
    start_dt, end_dt = _extract_statement_period_from_data(data)

    tx_dates = None
    if date_col in df.columns:
        try:
            tx_dates = _to_datetime_series(df[date_col])
        except Exception:
            tx_dates = None

    latest_dt = None
    if end_dt is not None and not pd.isna(end_dt):
        latest_dt = end_dt
    elif tx_dates is not None:
        good = tx_dates.dropna()
        if not good.empty:
            latest_dt = good.max()

    if latest_dt is None or pd.isna(latest_dt):
        return (False, None)

    today = pd.Timestamp.today().normalize()
    age_days = (today - latest_dt.normalize()).days

    if age_days > recent_window_days:
        reason = f"Latest available date is {latest_dt.date():%Y-%m-%d} ({age_days} days ago), beyond the recent window (≤{recent_window_days} days)."
        return (True, reason)

    return (False, None)


def detect_anomalies(data: Dict[str, Any]) -> pd.DataFrame:
    """
    Process bank statement's extracted data and detect anomalies.

    Args:
        data (dict): Extracted data from bank statement
    
    Returns:
        Tuple[bool, bool]: (large_deposits_detected, stale_statement_detected)
    """
    try:
        # Create DataFrame from extracted data
        df = _extract_transactions_df_from_data(data)
        
        # Reorder columns to match expected output format
        df = df[["Date", "Description", "WithdrawalAmount", "DepositAmount"]]

        anoms = detect_large_deposit_anomalies(
            df, deposit_col="DepositAmount", date_col="Date", desc_col="Description"
        )
        
        is_old, old_reason = detect_old_statement_for_data(
            data=data, df=df, date_col="Date", recent_window_days=90
        )

        large_deposit = not anoms.empty
        return (large_deposit, is_old)

    except Exception:
        # Return empty DataFrame with expected columns if processing fails
        logger.error("Error processing bank statement data for anomaly detection.")
        return pd.DataFrame(columns=["Date", "Description", "WithdrawalAmount", "DepositAmount"])
    