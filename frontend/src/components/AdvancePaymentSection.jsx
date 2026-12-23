import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, FileText, Upload } from 'lucide-react';
import API from '../api';
import { getImageUrl } from '../config';
import { formatPKR } from '../utils/pricing';

const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_RECEIPT_MB = 5;

const CopyButton = ({ text, label }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: the number is on screen to copy by hand */ }
  };
  return (
    <button type="button" onClick={copy} aria-label={label} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#D8C9C0] px-2.5 text-sm font-semibold text-[#5B1830] hover:border-[#5B1830]">
      {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}{copied ? 'Copied' : 'Copy'}
    </button>
  );
};

/** Checkout payment step: choose an account, transfer the amount, attach the receipt. */
const AdvancePaymentSection = ({ total, account, receipt, onAccountChange, onReceiptChange, errors }) => {
  const [fileError, setFileError] = useState('');
  const { data: accounts, isError, refetch } = useQuery({
    queryKey: ['payment-accounts'],
    queryFn: async () => (await API.get('/payment-accounts/active')).data.data || [],
    staleTime: 5 * 60 * 1000
  });

  // With a single account there is nothing to choose
  useEffect(() => {
    if (accounts?.length === 1 && !account) onAccountChange(accounts[0]);
  }, [accounts, account, onAccountChange]);

  const preview = useMemo(() => (receipt?.type.startsWith('image/') ? URL.createObjectURL(receipt) : null), [receipt]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pickFile = (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // lets the same file be chosen again
    if (!file) return;
    if (!RECEIPT_TYPES.includes(file.type)) return setFileError('Please choose a JPG, PNG, WebP or PDF file.');
    if (file.size > MAX_RECEIPT_MB * 1024 * 1024) return setFileError(`The file must be smaller than ${MAX_RECEIPT_MB} MB.`);
    setFileError('');
    onReceiptChange(file);
  };

  if (isError) {
    return <p className="text-sm text-[#4B4143]">Payment options could not be loaded. <button type="button" onClick={() => refetch()} className="font-semibold text-[#5B1830] underline">Try again</button></p>;
  }
  if (!accounts) return <div className="h-40 animate-pulse rounded-xl bg-[#F3ECE7]" aria-label="Loading payment options" />;
  if (accounts.length === 0) {
    return (
      <p role="alert" className="rounded-xl border border-[#E5C98F] bg-[#FFF8E8] p-4 text-sm text-[#5C4300]">
        We cannot take payments right now. Please <Link to="/contact" className="font-semibold underline">contact us</Link> and we will help you complete your order.
      </p>
    );
  }

  const receiptError = fileError || errors.receipt;
  const heading = 'font-body text-base font-bold text-[#241A1D]';

  return (
    <div className="space-y-7">
      <fieldset>
        <legend className={heading}>1. Choose where to pay</legend>
        <div className="mt-3 space-y-2">
          {accounts.map((a) => {
            const selected = account?._id === a._id;
            return (
              <div key={a._id} className={`rounded-xl border ${selected ? 'border-[#5B1830] ring-1 ring-[#5B1830]' : 'border-[#E0D5CE]'}`}>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-3.5">
                  <input type="radio" name="payment-account" checked={selected} onChange={() => onAccountChange(a)} className="h-4 w-4 accent-[#5B1830]" />
                  <span className="font-semibold text-[#241A1D]">{a.paymentType}</span>
                  <span className="truncate text-sm text-[#6B6163]">{a.title}</span>
                </label>
                {selected && (
                  <div className="flex flex-col gap-4 border-t border-[#EDE5DF] p-4 sm:flex-row sm:items-start sm:justify-between">
                    <dl className="min-w-0 space-y-3 text-sm">
                      <div>
                        <dt className="text-[#6B6163]">Amount to send</dt>
                        <dd className="text-xl font-bold text-[#5B1830]">{formatPKR(total)}</dd>
                      </div>
                      <div>
                        <dt className="text-[#6B6163]">Account number</dt>
                        <dd className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="break-all font-semibold tracking-wide text-[#241A1D]">{a.accountNumber}</span>
                          <CopyButton text={a.accountNumber} label="Copy account number" />
                        </dd>
                      </div>
                      {a.instructions && <div><dt className="sr-only">Instructions</dt><dd className="text-[#4B4143]">{a.instructions}</dd></div>}
                    </dl>
                    {a.qrCode && (
                      <figure className="shrink-0 text-center">
                        <img src={getImageUrl('qr-codes', a.qrCode.split(/[/\\]/).pop())} alt={`QR code for ${a.title}`} width="176" height="176" className="mx-auto h-44 w-44 rounded-lg border border-[#E0D5CE] bg-white object-contain p-1" />
                        <figcaption className="mt-1.5 text-xs text-[#6B6163]">Scan to pay</figcaption>
                      </figure>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {errors.account && <p role="alert" className="mt-2 text-sm font-medium text-[#B3261E]">{errors.account}</p>}
      </fieldset>

      <div>
        <h3 className={heading}>2. Attach your payment receipt</h3>
        <p className="mt-1 text-sm text-[#6B6163]">A screenshot or photo showing the amount and transaction ID.</p>
        <label className={`mt-3 flex cursor-pointer items-center gap-4 rounded-xl border-2 border-dashed p-4 focus-within:ring-2 focus-within:ring-[#C49A6C] hover:border-[#5B1830] ${receiptError ? 'border-[#B3261E]' : receipt ? 'border-[#1C6E49]' : 'border-[#CFC2BA]'}`}>
          <input type="file" accept={RECEIPT_TYPES.join(',')} onChange={pickFile} className="sr-only" aria-label="Payment receipt" />
          <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#FAF7F3] text-[#5B1830]">
            {preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : receipt ? <FileText className="h-7 w-7" aria-hidden="true" /> : <Upload className="h-7 w-7" aria-hidden="true" />}
          </span>
          <span className="min-w-0 text-sm">
            <span className="block truncate font-semibold text-[#241A1D]">{receipt ? receipt.name : 'Choose a file'}</span>
            <span className="text-[#6B6163]">{receipt ? 'Attached. Tap to change.' : `JPG, PNG, WebP or PDF, up to ${MAX_RECEIPT_MB} MB`}</span>
          </span>
        </label>
        {receiptError && <p role="alert" className="mt-2 text-sm font-medium text-[#B3261E]">{receiptError}</p>}
      </div>
    </div>
  );
};

export default AdvancePaymentSection;
