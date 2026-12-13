"""Keep only our own translator child in a kill-on-close Windows job."""
import ctypes as ct
from ctypes import wintypes as wt

class Limits(ct.Structure):
    _fields_=[('process_time',ct.c_int64),('job_time',ct.c_int64),('flags',wt.DWORD),
              ('min_ws',ct.c_size_t),('max_ws',ct.c_size_t),('active',wt.DWORD),('affinity',ct.c_size_t),
              ('priority',wt.DWORD),('sched',wt.DWORD),('counters',ct.c_uint64*6),('memory',ct.c_size_t*4)]

def supervise(process):
    k=ct.WinDLL('kernel32',use_last_error=True)
    k.CreateJobObjectW.restype=wt.HANDLE
    job=wt.HANDLE(k.CreateJobObjectW(None,None))
    if not job:raise ct.WinError(ct.get_last_error())
    limits=Limits()
    limits.flags=0x2000
    if not (k.SetInformationJobObject(job,9,ct.byref(limits),ct.sizeof(limits)) and
            k.AssignProcessToJobObject(job,wt.HANDLE(int(process._handle)))):
        err=ct.get_last_error()
        k.CloseHandle(job)
        raise ct.WinError(err)
    return lambda:k.CloseHandle(job)
