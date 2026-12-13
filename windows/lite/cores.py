"""Restrict only this worker to performance cores on hybrid Windows systems."""
import ctypes as c
import struct,os
def prefer_fast_cores():
    if os.environ.get('YTBI_ALL_CORES')=='1':return
    try:
        k=c.WinDLL('kernel32')
        n=c.c_uint32()
        query=k.GetSystemCpuSetInformation
        query(None,0,c.byref(n),None,0)
        if not 0<n.value<1000000:return
        buf=c.create_string_buffer(n.value)
        if not query(buf,len(buf),c.byref(n),None,0):return
        i=0
        cores={}
        while i<n.value:
            size,kind=struct.unpack_from('<II',buf,i)
            if size<20 or i+size>n.value:return
            if kind==0:
                group,index,core,llc,node,rank=struct.unpack_from('<HBBBBB',buf,i+12)
                if group!=0:return
                cores[index]=rank
            i+=size
        if len(set(cores.values()))<2:return
        h=c.c_void_p(-1)
        allowed,system=c.c_size_t(),c.c_size_t()
        if not k.GetProcessAffinityMask(h,c.byref(allowed),c.byref(system)):return
        mask=allowed.value & sum(1<<idx for idx,v in cores.items() if v==max(cores.values()))
        if mask.bit_count()>=6:k.SetProcessAffinityMask(h,c.c_size_t(mask))
    except (AttributeError,OSError,struct.error):pass
